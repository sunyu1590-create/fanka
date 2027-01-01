package com.heika.lite

import android.content.Context
import android.webkit.WebView
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import java.util.Locale

/**
 * 轻量版全站安全区桥接（仅 android-lite 使用，不侵入网页端源码）。
 *
 * 根因：
 * 1. Android System WebView 在 Edge-to-Edge（setDecorFitsSystemWindows(false) + targetSdk 35）下
 *    对 CSS `env(safe-area-inset-top/bottom/left/right)` 支持不稳定，常返回 0px（仅部分机型/内核
 *    返回 displayCutout，不含 statusBars），导致依赖 env() 的应用中心、视频流、创作者中心、商城等
 *    20+ CSS 文件中的顶栏/浮层全部延伸至系统状态栏。
 * 2. 旧版 injectSafeAreaBridge() 仅硬编码了 7 个选择器，且只在 onPageFinished 执行，
 *    既漏掉了绝大多数二级页面，也无法覆盖 Next.js App Router 客户端路由切换后动态挂载的 CSS chunk。
 *
 * 方案：
 * - 通过 WebViewCompat.addDocumentStartJavaScript 在首条 CSS 解析前注入运行时引擎；
 * - 对所有同源 CSSStyleSheet / adoptedStyleSheets / 内联 style（含 @media、@supports、@layer、
 *   @keyframes 及 CSS 嵌套规则）实时把 `env(safe-area-inset-*, fallback)` 改写为
 *   `max(env(safe-area-inset-*, fallback), var(--heika-lite-safe-*, 0px))`（天然幂等、防双倍叠加）；
 * - 监听 <link> load、MutationObserver、history.pushState/replaceState/popstate，确保 SPA 切页与
 *   动态加载路由 CSS 均立即生效；
 * - 仅对网页 CSS 本身未写 env() 或 sticky-to-0 存在重叠的少量顶栏（.topline、.mine-page、
 *   .chat-screen、.detail-header、.heika-apps-shell/.apc-header 等）注入补充规则。
 */
internal object LiteSafeAreaBridge {

    internal data class InsetsSnapshot(
        val topPx: Int,
        val bottomPx: Int,
        val leftPx: Int,
        val rightPx: Int,
        val density: Float
    ) {
        val safeDensity: Float get() = if (density > 0f && density.isFinite()) density else 1f
        val topDpFormatted: String get() = String.format(Locale.US, "%.2f", topPx.coerceAtLeast(0) / safeDensity)
        val bottomDpFormatted: String get() = String.format(Locale.US, "%.2f", bottomPx.coerceAtLeast(0) / safeDensity)
        val leftDpFormatted: String get() = String.format(Locale.US, "%.2f", leftPx.coerceAtLeast(0) / safeDensity)
        val rightDpFormatted: String get() = String.format(Locale.US, "%.2f", rightPx.coerceAtLeast(0) / safeDensity)
    }

    /** 仅在首帧 WindowInsets 尚未到达时作为冷启动兜底，避免第一帧闪入状态栏。 */
    fun fallbackStatusBarHeightPx(context: Context): Int {
        val res = context.resources
        val id = res.getIdentifier("status_bar_height", "dimen", "android")
        return if (id > 0) runCatching { res.getDimensionPixelSize(id) }.getOrDefault(0) else 0
    }

    fun install(webView: WebView, allowedOrigins: Set<String>, initial: InsetsSnapshot): Boolean {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            return false
        }
        return runCatching {
            WebViewCompat.addDocumentStartJavaScript(
                webView,
                buildEngineScript(initial),
                allowedOrigins
            )
            true
        }.getOrDefault(false)
    }

    fun pushInsets(webView: WebView, snapshot: InsetsSnapshot) {
        val js = buildUpdateOrBootstrapScript(snapshot)
        webView.post { runCatching { webView.evaluateJavascript(js, null) } }
    }

    fun sync(webView: WebView, snapshot: InsetsSnapshot) {
        val js = buildUpdateOrBootstrapScript(snapshot)
        webView.post { runCatching { webView.evaluateJavascript(js, null) } }
    }

    private fun buildUpdateOrBootstrapScript(snapshot: InsetsSnapshot): String {
        val args = "${snapshot.topPx.coerceAtLeast(0)},${snapshot.bottomPx.coerceAtLeast(0)}," +
            "${snapshot.leftPx.coerceAtLeast(0)},${snapshot.rightPx.coerceAtLeast(0)}," +
            String.format(Locale.US, "%.4f", snapshot.safeDensity)
        val bootstrap = buildEngineScript(snapshot)
        return """
            (function(){
              if (window.__heikaLiteSafeArea && window.__heikaLiteSafeArea.version === 2) {
                window.__heikaLiteSafeArea.setInsets($args);
                window.__heikaLiteSafeArea.scan();
                return;
              }
              $bootstrap
            })();
        """.trimIndent()
    }

    internal fun buildEngineScript(initial: InsetsSnapshot): String {
        val initTop = initial.topPx.coerceAtLeast(0)
        val initBottom = initial.bottomPx.coerceAtLeast(0)
        val initLeft = initial.leftPx.coerceAtLeast(0)
        val initRight = initial.rightPx.coerceAtLeast(0)
        val initDpr = String.format(Locale.US, "%.4f", initial.safeDensity)

        return """
            (function(){
              try {
                if (window.__heikaLiteSafeArea && window.__heikaLiteSafeArea.version === 2) {
                  window.__heikaLiteSafeArea.setInsets($initTop, $initBottom, $initLeft, $initRight, $initDpr);
                  window.__heikaLiteSafeArea.scan();
                  return;
                }

                var STYLE_ID = '__heika_lite_safe_area__';
                var SAFE_TOP_EFF = 'var(--heika-lite-safe-top-eff, 0px)';
                var INSET_MAP = {
                  'safe-area-inset-top': '--heika-lite-safe-top',
                  'safe-area-inset-bottom': '--heika-lite-safe-bottom',
                  'safe-area-inset-left': '--heika-lite-safe-left',
                  'safe-area-inset-right': '--heika-lite-safe-right'
                };
                var state = {
                  topPx: $initTop,
                  bottomPx: $initBottom,
                  leftPx: $initLeft,
                  rightPx: $initRight,
                  dpr: $initDpr
                };
                var processedSheets = new WeakMap();
                var hookedLinks = new WeakSet();
                var scanTimer = 0;

                function effectiveDpr() {
                  var wd = window.devicePixelRatio;
                  if (wd && wd > 0 && isFinite(wd)) return wd;
                  return state.dpr > 0 ? state.dpr : 1;
                }

                function toCssPx(px) {
                  return (Math.max(0, px || 0) / effectiveDpr()).toFixed(2) + 'px';
                }

                function findMatchingParen(str, openIdx) {
                  var depth = 0;
                  var quote = '';
                  for (var i = openIdx; i < str.length; i++) {
                    var ch = str.charAt(i);
                    if (quote) {
                      if (ch === '\\') { i++; continue; }
                      if (ch === quote) quote = '';
                      continue;
                    }
                    if (ch === '"' || ch === "'") { quote = ch; continue; }
                    if (ch === '(') depth++;
                    else if (ch === ')') {
                      depth--;
                      if (depth === 0) return i;
                    }
                  }
                  return -1;
                }

                function splitTopLevelComma(str) {
                  var depth = 0;
                  var quote = '';
                  for (var i = 0; i < str.length; i++) {
                    var ch = str.charAt(i);
                    if (quote) {
                      if (ch === '\\') { i++; continue; }
                      if (ch === quote) quote = '';
                      continue;
                    }
                    if (ch === '"' || ch === "'") { quote = ch; continue; }
                    if (ch === '(') depth++;
                    else if (ch === ')') depth--;
                    else if (ch === ',' && depth === 0) {
                      return [str.slice(0, i), str.slice(i + 1)];
                    }
                  }
                  return [str, ''];
                }

                function isIdentChar(ch) {
                  return /[a-zA-Z0-9_-]/.test(ch);
                }

                function rewriteEnvSafeArea(text) {
                  if (!text || text.toLowerCase().indexOf('safe-area-inset-') === -1) return text;
                  var out = '';
                  var pos = 0;
                  var len = text.length;
                  var quote = '';
                  while (pos < len) {
                    var ch = text.charAt(pos);
                    if (quote) {
                      out += ch;
                      if (ch === '\\' && pos + 1 < len) { out += text.charAt(pos + 1); pos += 2; continue; }
                      if (ch === quote) quote = '';
                      pos++;
                      continue;
                    }
                    if (ch === '"' || ch === "'") {
                      quote = ch;
                      out += ch;
                      pos++;
                      continue;
                    }
                    var lower4 = text.slice(pos, pos + 4).toLowerCase();
                    if (lower4 === 'env(' && (pos === 0 || !isIdentChar(text.charAt(pos - 1)))) {
                      var closeIdx = findMatchingParen(text, pos + 3);
                      if (closeIdx !== -1) {
                        var inner = text.slice(pos + 4, closeIdx);
                        var parts = splitTopLevelComma(inner);
                        var name = parts[0].trim().toLowerCase();
                        var fallback = parts[1].trim();
                        var varName = INSET_MAP[name];
                        if (varName) {
                          var tail = text.slice(closeIdx + 1, closeIdx + 48);
                          var alreadyWrapped = /^\s*,\s*var\(--heika-lite-safe-/.test(tail);
                          var envExpr = fallback
                            ? 'env(' + name + ', ' + fallback + ')'
                            : 'env(' + name + ', 0px)';
                          if (alreadyWrapped) {
                            out += text.slice(pos, closeIdx + 1);
                          } else {
                            out += 'max(' + envExpr + ', var(' + varName + ', 0px))';
                          }
                          pos = closeIdx + 1;
                          continue;
                        }
                      }
                    }
                    out += ch;
                    pos++;
                  }
                  return out;
                }

                function rewriteStyleDeclaration(style) {
                  if (!style) return false;
                  var changed = false;
                  var matchedProp = false;
                  for (var i = 0; i < style.length; i++) {
                    var prop = style[i];
                    var val = style.getPropertyValue(prop);
                    if (val && val.toLowerCase().indexOf('safe-area-inset-') !== -1) {
                      matchedProp = true;
                      var nextVal = rewriteEnvSafeArea(val);
                      if (nextVal !== val) {
                        var prio = style.getPropertyPriority(prop);
                        try {
                          style.setProperty(prop, nextVal, prio);
                          changed = true;
                        } catch (e) {}
                      }
                    }
                  }
                  return matchedProp ? changed : null;
                }

                function rewriteRuleList(ruleList, parent) {
                  if (!ruleList || !ruleList.length) return;
                  for (var i = 0; i < ruleList.length; i++) {
                    var rule = ruleList[i];
                    if (!rule) continue;
                    if (rule.styleSheet) {
                      scanSheet(rule.styleSheet);
                      continue;
                    }
                    var rawText = '';
                    try { rawText = rule.cssText || ''; } catch (e) { continue; }
                    if (rawText.toLowerCase().indexOf('safe-area-inset-') === -1) continue;

                    if (rule.style) {
                      var res = rewriteStyleDeclaration(rule.style);
                      if (res === null && parent && typeof parent.insertRule === 'function' && typeof parent.deleteRule === 'function') {
                        var nextRule = rewriteEnvSafeArea(rawText);
                        if (nextRule !== rawText) {
                          try {
                            // 先插入再删除：避免个别非常规规则 insertRule 抛错时丢失原样式。
                            parent.insertRule(nextRule, i + 1);
                            parent.deleteRule(i);
                            rule = ruleList[i];
                          } catch (e) {}
                        }
                      }
                    }
                    if (rule && rule.cssRules && rule.cssRules.length) {
                      rewriteRuleList(rule.cssRules, rule);
                    }
                  }
                }

                function scanSheet(sheet) {
                  if (!sheet) return;
                  try {
                    var owner = sheet.ownerNode;
                    if (owner && owner.id === STYLE_ID) return;
                  } catch (e) {}
                  var rules;
                  try {
                    rules = sheet.cssRules;
                  } catch (e) {
                    // 跨域样式表或尚未加载完成，跳过且不标记已处理。
                    return;
                  }
                  if (!rules) return;
                  var prevLen = processedSheets.get(sheet);
                  if (prevLen === rules.length) return;
                  try {
                    rewriteRuleList(rules, sheet);
                    processedSheets.set(sheet, rules.length);
                  } catch (e) {}
                }

                function hookLinkNode(node) {
                  if (!node || node.tagName !== 'LINK') return;
                  var rel = (node.getAttribute('rel') || '').toLowerCase();
                  if (rel.indexOf('stylesheet') === -1) return;
                  if (!hookedLinks.has(node)) {
                    hookedLinks.add(node);
                    node.addEventListener('load', function(){
                      try { if (node.sheet) processedSheets.delete(node.sheet); } catch (e) {}
                      scheduleScan();
                    }, { once: true });
                  }
                }

                function scanInlineStyles() {
                  if (!document.querySelectorAll) return;
                  var nodes;
                  try {
                    nodes = document.querySelectorAll('[style*="safe-area-inset-"]');
                  } catch (e) { return; }
                  for (var i = 0; i < nodes.length; i++) {
                    var el = nodes[i];
                    if (el && el.style) rewriteStyleDeclaration(el.style);
                  }
                }

                function scanAll() {
                  var sheets = document.styleSheets;
                  if (sheets) {
                    for (var i = 0; i < sheets.length; i++) {
                      scanSheet(sheets[i]);
                    }
                  }
                  if (document.adoptedStyleSheets && document.adoptedStyleSheets.length) {
                    for (var j = 0; j < document.adoptedStyleSheets.length; j++) {
                      scanSheet(document.adoptedStyleSheets[j]);
                    }
                  }
                  var links = document.querySelectorAll ? document.querySelectorAll('link[rel~="stylesheet"]') : null;
                  if (links) {
                    for (var k = 0; k < links.length; k++) hookLinkNode(links[k]);
                  }
                  scanInlineStyles();
                }

                function scheduleScan(delay) {
                  if (delay && delay > 0) {
                    setTimeout(function(){ try { scanAll(); } catch (e) {} }, delay);
                    return;
                  }
                  if (scanTimer) return;
                  var run = function(){
                    scanTimer = 0;
                    try { scanAll(); } catch (e) {}
                  };
                  if (typeof requestAnimationFrame === 'function') {
                    scanTimer = requestAnimationFrame(run);
                  } else {
                    scanTimer = setTimeout(run, 16);
                  }
                }

                function setVarIfChanged(style, name, value) {
                  if (style.getPropertyValue(name) !== value) {
                    style.setProperty(name, value);
                  }
                }

                function applyCssVarsAndOverrides() {
                  var root = document.documentElement;
                  if (!root) return;
                  setVarIfChanged(root.style, '--heika-lite-safe-top', toCssPx(state.topPx));
                  setVarIfChanged(root.style, '--heika-lite-safe-bottom', toCssPx(state.bottomPx));
                  setVarIfChanged(root.style, '--heika-lite-safe-left', toCssPx(state.leftPx));
                  setVarIfChanged(root.style, '--heika-lite-safe-right', toCssPx(state.rightPx));
                  setVarIfChanged(
                    root.style,
                    '--heika-lite-safe-top-eff',
                    'max(env(safe-area-inset-top, 0px), var(--heika-lite-safe-top, 0px))'
                  );
                  setVarIfChanged(
                    root.style,
                    '--heika-lite-safe-bottom-eff',
                    'max(env(safe-area-inset-bottom, 0px), var(--heika-lite-safe-bottom, 0px))'
                  );

                  var existing = document.getElementById(STYLE_ID);
                  if (state.topPx <= 0) {
                    if (existing) existing.remove();
                    return;
                  }

                  // 仅补充网页 CSS 本身未写 env(safe-area-inset-top) 或 sticky-to-0 存在重叠的顶栏；
                  // 其余 20+ CSS 文件（视频流、应用中心各子页、创作者、商城、福利、装扮、草稿、探索等）
                  // 全部由上方通用 CSSStyleSheet 改写引擎自动接管。
                  var css = [
                    '.app .topline, .app .topline.mine-topline, .app .topline.is-discover-topline, .app .topline.secondary-topline { height: calc(var(--topbar-h, 58px) + ' + SAFE_TOP_EFF + ') !important; min-height: calc(var(--topbar-h, 58px) + ' + SAFE_TOP_EFF + ') !important; padding-top: ' + SAFE_TOP_EFF + ' !important; box-sizing: border-box !important; }',
                    '@media (max-width: 1023px) { .page.mine-page { margin-top: calc(-1 * (var(--topbar-h, 58px) + ' + SAFE_TOP_EFF + ')) !important; padding-top: 0 !important; } .page.mine-page .profile-hero-cover-actions { top: calc(var(--topbar-h, 58px) + ' + SAFE_TOP_EFF + ' + 10px) !important; } }',
                    '.chat-screen { padding-top: 0 !important; }',
                    '.chat-screen .chat-topbar { min-height: calc(56px + ' + SAFE_TOP_EFF + ') !important; padding-top: ' + SAFE_TOP_EFF + ' !important; box-sizing: border-box !important; }',
                    '.detail-header { height: calc(54px + ' + SAFE_TOP_EFF + ') !important; min-height: calc(54px + ' + SAFE_TOP_EFF + ') !important; padding-top: ' + SAFE_TOP_EFF + ' !important; box-sizing: border-box !important; }',
                    '.composer-topbar { min-height: calc(66px + ' + SAFE_TOP_EFF + ') !important; padding-top: ' + SAFE_TOP_EFF + ' !important; box-sizing: border-box !important; }',
                    '.heika-apps-shell { padding-top: 0 !important; }',
                    '.heika-apps-shell > .apc-header { padding-top: ' + SAFE_TOP_EFF + ' !important; }',
                    '.heika-apps-shell .apc-discover-sticky { top: calc(52px + ' + SAFE_TOP_EFF + ') !important; }',
                    '.apps-subnav-bar.is-sticky { top: calc(var(--apps-header-h, 52px) + ' + SAFE_TOP_EFF + ') !important; }',
                    '@media (min-width: 960px) { .apps-publish-header:not(.is-app-embed) { padding-top: ' + SAFE_TOP_EFF + ' !important; } }',
                    '.heika-apps-shell .apps-detail-topbar { height: calc(48px + ' + SAFE_TOP_EFF + ') !important; min-height: calc(48px + ' + SAFE_TOP_EFF + ') !important; padding-top: ' + SAFE_TOP_EFF + ' !important; box-sizing: border-box !important; }',
                    '.official-inbox-page { padding-top: ' + SAFE_TOP_EFF + ' !important; }',
                    '.toast { top: max(64px, calc(' + SAFE_TOP_EFF + ' + 64px)) !important; }'
                  ].join('\n');

                  if (!existing) {
                    existing = document.createElement('style');
                    existing.id = STYLE_ID;
                    (document.head || root).appendChild(existing);
                  } else if (document.head && existing.parentNode === document.head && document.head.lastElementChild !== existing) {
                    // 保持补充样式位于 <head> 末尾，防止被 SPA 动态挂载的路由 CSS 覆盖。
                    document.head.appendChild(existing);
                  }
                  if (existing.textContent !== css) existing.textContent = css;
                }

                function installObservers() {
                  if (typeof document.addEventListener === 'function') {
                    document.addEventListener('load', function(e){
                      var t = e && e.target;
                      if (t && t.tagName === 'LINK') {
                        try { if (t.sheet) processedSheets.delete(t.sheet); } catch (err) {}
                        scheduleScan();
                        applyCssVarsAndOverrides();
                      }
                    }, true);
                    document.addEventListener('DOMContentLoaded', function(){
                      applyCssVarsAndOverrides();
                      scanAll();
                    }, { once: true });
                  }
                  if (typeof window.addEventListener === 'function') {
                    window.addEventListener('load', function(){
                      applyCssVarsAndOverrides();
                      scanAll();
                      scheduleScan(300);
                    }, { once: true });
                    window.addEventListener('popstate', function(){
                      applyCssVarsAndOverrides();
                      scheduleScan();
                      scheduleScan(200);
                    });
                    window.addEventListener('resize', function(){
                      applyCssVarsAndOverrides();
                    });
                  }

                  if (typeof MutationObserver === 'function' && document.documentElement) {
                    var mo = new MutationObserver(function(mutations){
                      var needScan = false;
                      for (var i = 0; i < mutations.length; i++) {
                        var m = mutations[i];
                        if (m.type === 'characterData') {
                          var p = m.target && m.target.parentNode;
                          if (p && p.tagName === 'STYLE' && p.id !== STYLE_ID && p.sheet) {
                            processedSheets.delete(p.sheet);
                            needScan = true;
                          }
                          continue;
                        }
                        if (m.type === 'childList') {
                          if (m.target && m.target.tagName === 'STYLE' && m.target.id !== STYLE_ID && m.target.sheet) {
                            processedSheets.delete(m.target.sheet);
                            needScan = true;
                          }
                          var added = m.addedNodes;
                          for (var j = 0; j < added.length; j++) {
                            var n = added[j];
                            if (!n || n.nodeType !== 1) continue;
                            if (n.id === STYLE_ID) continue;
                            if (n.tagName === 'LINK') {
                              hookLinkNode(n);
                              needScan = true;
                            } else if (n.tagName === 'STYLE') {
                              if (n.sheet) processedSheets.delete(n.sheet);
                              needScan = true;
                            } else if (n.querySelectorAll) {
                              var sub = n.querySelectorAll('link[rel~="stylesheet"], style');
                              if (sub && sub.length) {
                                for (var k = 0; k < sub.length; k++) {
                                  if (sub[k].tagName === 'LINK') hookLinkNode(sub[k]);
                                  else if (sub[k].sheet) processedSheets.delete(sub[k].sheet);
                                }
                                needScan = true;
                              }
                            }
                          }
                        }
                      }
                      if (needScan) {
                        scheduleScan();
                        applyCssVarsAndOverrides();
                      }
                    });
                    mo.observe(document.documentElement, {
                      childList: true,
                      subtree: true,
                      characterData: true
                    });
                  }

                  // 监听 Next.js App Router SPA 跳转，动态挂载路由 CSS 后立即补注。
                  try {
                    ['pushState', 'replaceState'].forEach(function(fn){
                      var orig = history[fn];
                      if (typeof orig !== 'function' || orig.__heikaSafeWrapped) return;
                      var wrapped = function(){
                        var res = orig.apply(this, arguments);
                        applyCssVarsAndOverrides();
                        scheduleScan();
                        scheduleScan(160);
                        scheduleScan(500);
                        return res;
                      };
                      wrapped.__heikaSafeWrapped = true;
                      history[fn] = wrapped;
                    });
                  } catch (e) {}
                }

                window.__heikaLiteSafeArea = {
                  version: 2,
                  rewriteEnvSafeArea: rewriteEnvSafeArea,
                  setInsets: function(topPx, bottomPx, leftPx, rightPx, dpr) {
                    state.topPx = topPx || 0;
                    state.bottomPx = bottomPx || 0;
                    state.leftPx = leftPx || 0;
                    state.rightPx = rightPx || 0;
                    if (dpr && dpr > 0) state.dpr = dpr;
                    applyCssVarsAndOverrides();
                  },
                  scan: function() {
                    applyCssVarsAndOverrides();
                    scanAll();
                  }
                };

                applyCssVarsAndOverrides();
                scanAll();
                installObservers();
              } catch (e) {}
            })();
        """.trimIndent()
    }
}
