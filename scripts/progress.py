#!/usr/bin/env python3
"""HEIKA 发版实时进度写入器。

维护页轮询 /__progress，读取本脚本原子写入的 progress.json。
所有百分比都来自真实构建事件：阶段完成、Docker 构建步骤、Gradle 任务、
健康检查结果，不使用定时器伪造进度。

用法示例：
  progress.py init --version 2.78.20 --previous 2.78.19
  progress.py stage prepare --detail "校验仓库状态"
  progress.py sub 1 2
  progress.py done-stage
  docker build ... 2>&1 | tee build.log | progress.py pipe-web
  bash scripts/build-native.sh 2>&1 | progress.py pipe-apk
  progress.py finish --message "已更新到 2.78.20"
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import tempfile
import time

DEFAULT_PATH = "/home/ubuntu/maintenance/progress.json"
PATH = os.environ.get("HEIKA_PROGRESS_FILE", DEFAULT_PATH)

STAGES = [
    {"key": "prepare", "label": "准备与备份", "weight": 12, "eta": 90,
     "hint": "记录回滚点与数据库快照"},
    {"key": "maintenance", "label": "切换维护模式", "weight": 3, "eta": 20,
     "hint": "Caddy 接管全站请求"},
    {"key": "stop", "label": "释放服务器资源", "weight": 4, "eta": 30,
     "hint": "暂停数据库与应用容器"},
    {"key": "verify", "label": "代码检查与测试", "weight": 8, "eta": 180,
     "hint": "TypeScript 与单元测试"},
    {"key": "web", "label": "构建 Web 服务", "weight": 37, "eta": 480,
     "hint": "Next.js 生产镜像"},
    {"key": "apk", "label": "构建安卓 App", "weight": 27, "eta": 360,
     "hint": "Gradle Release APK"},
    {"key": "deploy", "label": "恢复数据与部署", "weight": 7, "eta": 150,
     "hint": "启动服务并切换镜像"},
    {"key": "health", "label": "上线健康检查", "weight": 2, "eta": 60,
     "hint": "页面与接口可用性"},
]
STAGE_BY_KEY = {s["key"]: s for s in STAGES}


def now() -> int:
    return int(time.time())


def clamp(value: float, low: float = 0.0, high: float = 100.0) -> float:
    return max(low, min(high, value))


def load() -> dict | None:
    try:
        with open(PATH, encoding="utf-8") as handle:
            return json.load(handle)
    except Exception:
        return None


def save(state: dict) -> None:
    state["updated_at"] = now()
    folder = os.path.dirname(PATH) or "."
    os.makedirs(folder, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=folder, prefix=".progress-", suffix=".json")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump(state, handle, ensure_ascii=False, separators=(",", ":"))
            handle.flush()
            os.fsync(handle.fileno())
        os.chmod(tmp, 0o644)
        os.replace(tmp, PATH)
    finally:
        if os.path.exists(tmp):
            try:
                os.unlink(tmp)
            except OSError:
                pass


def log_event(state: dict, text: str) -> None:
    entries = state.setdefault("log", [])
    if entries and entries[-1].get("text") == text:
        return
    entries.append({"t": now(), "text": text})
    del entries[:-8]


def recalc(state: dict) -> None:
    steps = state.get("steps", [])
    total = 0.0
    for step in steps:
        total += float(step["weight"]) * clamp(float(step.get("percent", 0))) / 100.0

    if state.get("status") == "done":
        state["percent"] = 100.0
    elif state.get("status") == "failed":
        state["percent"] = round(min(total, 99.9), 1)
    else:
        state["percent"] = round(min(total, 99.9), 1)

    if state.get("status") == "running":
        remain = 0.0
        for step in steps:
            status = step.get("status")
            if status == "done":
                continue
            eta = float(step.get("eta", 0))
            if status == "running":
                remain += eta * (1 - clamp(float(step.get("percent", 0))) / 100.0)
            else:
                remain += eta
        state["eta_seconds"] = int(max(15, remain))


def current_step(state: dict) -> dict | None:
    key = state.get("stage")
    for step in state.get("steps", []):
        if step["key"] == key:
            return step
    return None


def command_init(args: argparse.Namespace) -> None:
    stamp = now()
    steps = [{
        "key": stage["key"],
        "label": stage["label"],
        "hint": stage["hint"],
        "weight": stage["weight"],
        "eta": stage["eta"],
        "status": "pending",
        "percent": 0,
    } for stage in STAGES]
    state = {
        "version": args.version,
        "previous_version": args.previous or "",
        "status": "running",
        "stage": None,
        "title": "正在准备更新",
        "detail": "正在校验发版环境",
        "percent": 0.0,
        "eta_seconds": sum(s["eta"] for s in STAGES),
        "started_at": stamp,
        "updated_at": stamp,
        "finished_at": None,
        "steps": steps,
        "log": [],
    }
    log_event(state, "发版任务已启动")
    save(state)


def command_stage(args: argparse.Namespace) -> None:
    state = load()
    if not state:
        return
    current = current_step(state)
    if current and current.get("status") == "running":
        current["status"] = "done"
        current["percent"] = 100

    stage = STAGE_BY_KEY.get(args.key)
    if not stage:
        return
    target = next((s for s in state["steps"] if s["key"] == args.key), None)
    if not target:
        return
    target["status"] = "running"
    target["percent"] = float(args.percent or 0)
    state["stage"] = args.key
    state["status"] = "running"
    state["title"] = target["label"]
    state["detail"] = args.detail or target["hint"]
    log_event(state, f"开始：{target['label']}")
    recalc(state)
    save(state)


def command_detail(args: argparse.Namespace) -> None:
    state = load()
    if not state:
        return
    state["detail"] = args.text
    if args.log:
        log_event(state, args.text)
    save(state)


def command_sub(args: argparse.Namespace) -> None:
    state = load()
    if not state:
        return
    step = current_step(state)
    if not step or step.get("status") == "done":
        return
    total = max(1, args.total)
    percent = clamp(args.done / total * 100.0, 0, 99.0)
    if percent > float(step.get("percent", 0)):
        step["percent"] = round(percent, 1)
    recalc(state)
    save(state)


def command_done_stage(_: argparse.Namespace) -> None:
    state = load()
    if not state:
        return
    step = current_step(state)
    if not step:
        return
    step["status"] = "done"
    step["percent"] = 100
    log_event(state, f"完成：{step['label']}")
    recalc(state)
    save(state)


def command_finish(args: argparse.Namespace) -> None:
    state = load()
    if not state:
        return
    for step in state.get("steps", []):
        step["status"] = "done"
        step["percent"] = 100
    stamp = now()
    state["status"] = "done"
    state["stage"] = None
    state["title"] = "更新完成"
    state["detail"] = args.message or "所有服务已恢复，页面将自动进入"
    state["finished_at"] = stamp
    state["percent"] = 100.0
    state["eta_seconds"] = 0
    log_event(state, state["detail"])
    save(state)


def command_fail(args: argparse.Namespace) -> None:
    state = load()
    if not state:
        return
    stamp = now()
    step = current_step(state)
    if step and step.get("status") == "running":
        step["status"] = "failed"
    state["status"] = "failed"
    state["title"] = "更新未完成"
    state["detail"] = args.message or "旧版本已自动恢复，请稍后重试"
    state["finished_at"] = stamp
    log_event(state, state["detail"])
    recalc(state)
    save(state)


def write_pipe(state: dict, percent: float, detail: str, last: dict) -> None:
    step = current_step(state)
    if not step:
        return
    percent = clamp(percent, 0, 99.0)
    changed = percent - float(step.get("percent", 0)) >= 0.4
    if percent > float(step.get("percent", 0)):
        step["percent"] = round(percent, 1)
    stamp = time.time()
    if changed or stamp - last.get("at", 0) >= 1.5:
        if detail != state.get("detail"):
            log_event(state, detail)
        state["detail"] = detail
        recalc(state)
        save(state)
        last["at"] = stamp


DOCKER_STAGE_WEIGHTS = [("deps", 0.22), ("builder", 0.54), ("runner", 0.24)]


def command_pipe_web(_: argparse.Namespace) -> None:
    state = load()
    if not state:
        for line in sys.stdin:
            sys.stdout.write(line)
        return
    state["title"] = "构建 Web 服务"
    best = 0.0
    last: dict = {}
    stage_names = [name for name, _ in DOCKER_STAGE_WEIGHTS]
    stage_weights = dict(DOCKER_STAGE_WEIGHTS)
    pattern = re.compile(r"#\d+\s+\[([A-Za-z0-9_.\-/]+)\s+(\d+)/(\d+)\]")
    for line in sys.stdin:
        sys.stdout.write(line)
        sys.stdout.flush()
        match = pattern.search(line)
        if match:
            name, index, total = match.group(1), int(match.group(2)), int(match.group(3))
            if name in stage_weights and total > 0:
                base = sum(stage_weights[n] for n in stage_names[:stage_names.index(name)])
                fraction = (index - 1 + 0.7) / total
                percent = (base + stage_weights[name] * fraction) * 96.0
                if percent > best:
                    best = percent
                    write_pipe(state, percent, f"Docker · {name} 第 {index}/{total} 步", last)
        elif "exporting to image" in line:
            write_pipe(state, 98.0, "Docker · 正在导出镜像层", last)
        elif "naming to" in line or "writing image" in line:
            write_pipe(state, 98.8, "Docker · 正在写入镜像", last)
    recalc(state)
    save(state)

GRADLE_MILESTONES = [
    (":app:preBuild", 4.0),
    (":app:preReleaseBuild", 8.0),
    (":app:mergeReleaseResources", 16.0),
    (":app:processReleaseResources", 22.0),
    (":app:compileReleaseKotlin", 46.0),
    (":app:compileReleaseJavaWithJavac", 52.0),
    (":app:dexBuilderRelease", 64.0),
    (":app:mergeReleaseNativeLibs", 72.0),
    (":app:mergeReleaseJniLibFolders", 76.0),
    (":app:packageRelease", 88.0),
    (":app:assembleRelease", 95.0),
]


def command_pipe_apk(_: argparse.Namespace) -> None:
    state = load()
    if not state:
        for line in sys.stdin:
            sys.stdout.write(line)
        return
    state["title"] = "构建安卓 App"
    best = 0.0
    tasks = 0
    last: dict = {}
    pattern = re.compile(r"^>\s*Task\s+(:\S+)")
    for line in sys.stdin:
        sys.stdout.write(line)
        sys.stdout.flush()
        match = pattern.search(line)
        if match:
            task = match.group(1)
            tasks += 1
            for marker, percent in GRADLE_MILESTONES:
                if task == marker and percent > best:
                    best = percent
                    write_pipe(state, best, f"Gradle · {task} · 已执行 {tasks} 个任务", last)
                    break
        elif "BUILD SUCCESSFUL" in line:
            write_pipe(state, 99.0, "Gradle 构建成功，正在校验签名与版本", last)
    recalc(state)
    save(state)


def command_show(_: argparse.Namespace) -> None:
    state = load()
    if state:
        json.dump(state, sys.stdout, ensure_ascii=False, indent=2)
        sys.stdout.write("\n")


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="HEIKA 发版实时进度写入器")
    sub = parser.add_subparsers(dest="command", required=True)

    init = sub.add_parser("init", help="初始化一次发版进度")
    init.add_argument("--version", required=True)
    init.add_argument("--previous", default="")
    init.set_defaults(func=command_init)

    stage = sub.add_parser("stage", help="开始一个新阶段")
    stage.add_argument("key", choices=[s["key"] for s in STAGES])
    stage.add_argument("--detail", default="")
    stage.add_argument("--percent", type=float, default=0)
    stage.set_defaults(func=command_stage)

    detail = sub.add_parser("detail", help="更新当前阶段说明")
    detail.add_argument("text")
    detail.add_argument("--log", action="store_true")
    detail.set_defaults(func=command_detail)

    sub_cmd = sub.add_parser("sub", help="设置当前阶段的子进度")
    sub_cmd.add_argument("done", type=float)
    sub_cmd.add_argument("total", type=float)
    sub_cmd.set_defaults(func=command_sub)

    done_stage = sub.add_parser("done-stage", help="当前阶段完成")
    done_stage.set_defaults(func=command_done_stage)

    finish = sub.add_parser("finish", help="全部完成")
    finish.add_argument("--message", default="")
    finish.set_defaults(func=command_finish)

    fail = sub.add_parser("fail", help="标记失败")
    fail.add_argument("--message", default="")
    fail.set_defaults(func=command_fail)

    sub.add_parser("show", help="打印当前进度").set_defaults(func=command_show)

    pipe_web = sub.add_parser("pipe-web", help="解析 docker build --progress=plain 输出")
    pipe_web.set_defaults(func=command_pipe_web)

    pipe_apk = sub.add_parser("pipe-apk", help="解析 Gradle --console=plain 输出")
    pipe_apk.set_defaults(func=command_pipe_apk)

    return parser


def main() -> int:
    args = build_parser().parse_args()
    args.func(args)
    return 0


if __name__ == "__main__":
    sys.exit(main())
