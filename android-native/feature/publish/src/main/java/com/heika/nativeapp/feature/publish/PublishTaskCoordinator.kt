package com.heika.nativeapp.feature.publish

import com.heika.nativeapp.data.HeikaLocale
import java.util.UUID
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/**
 * 当前发布会话的内存状态，用于全屏进度页展示真实阶段和上传量。
 *
 * 状态不负责后台运行或导航；发布协程属于当前 ViewModel，成功或失败后由发布页处理。
 */
data class PublishTaskImageUi(
    val key: String,
    val name: String,
    val percent: Int = 0,
    val state: String = "等待上传",
    val failed: Boolean = false,
)

data class PublishTaskUi(
    val taskKey: String,
    val title: String,
    val stage: String,
    val percent: Int = 0,
    val totalImages: Int = 0,
    val readyImages: Int = 0,
    val failedImages: Int = 0,
    val sentBytes: Long = 0,
    val totalBytes: Long = 0,
    val speedBps: Long = 0,
    val images: List<PublishTaskImageUi> = emptyList(),
    val error: String? = null,
    val finished: Boolean = false,
    val published: Boolean = false,
    val underReview: Boolean = false,
    val finishedAt: Long = 0L,
)

object PublishTaskCoordinator {
    private val mutableTasks = MutableStateFlow<List<PublishTaskUi>>(emptyList())
    val tasks = mutableTasks.asStateFlow()

    private val mutableActiveKey = MutableStateFlow<String?>(null)
    val activeKey = mutableActiveKey.asStateFlow()

    fun start(title: String): String {
        val key = UUID.randomUUID().toString()
        val task = PublishTaskUi(taskKey = key, title = title.ifBlank { HeikaLocale.t("未命名作品") }, stage = HeikaLocale.t("正在保存内容快照"))
        mutableTasks.update { list -> (list + task).takeLast(8) }
        mutableActiveKey.value = key
        return key
    }

    private fun updateTask(key: String?, transform: (PublishTaskUi) -> PublishTaskUi) {
        val target = key ?: mutableActiveKey.value ?: return
        mutableTasks.update { list -> list.map { if (it.taskKey == target) transform(it) else it } }
    }

    fun stage(
        stage: String,
        percent: Int? = null,
        totalImages: Int? = null,
        readyImages: Int? = null,
        failedImages: Int? = null,
        taskKey: String? = null,
    ) {
        updateTask(taskKey) { current ->
            current.copy(
                stage = stage,
                percent = percent ?: current.percent,
                totalImages = totalImages ?: current.totalImages,
                readyImages = readyImages ?: current.readyImages,
                failedImages = failedImages ?: current.failedImages,
            )
        }
    }

    /** 高频进度：真实字节 + 单张状态，只更新内存。 */
    fun progress(
        sentBytes: Long,
        totalBytes: Long,
        speedBps: Long,
        readyImages: Int,
        failedImages: Int,
        images: List<PublishTaskImageUi>,
        taskKey: String? = null,
    ) {
        updateTask(taskKey) { current ->
            val percent = when {
                totalBytes > 0 -> ((sentBytes * 100) / totalBytes).toInt().coerceIn(0, 99)
                current.totalImages > 0 -> (readyImages * 100 / current.totalImages).coerceIn(0, 99)
                else -> current.percent
            }
            current.copy(
                percent = percent,
                sentBytes = sentBytes,
                totalBytes = totalBytes,
                speedBps = speedBps,
                readyImages = readyImages,
                failedImages = failedImages,
                images = images,
            )
        }
    }

    fun fail(message: String, taskKey: String? = null) {
        updateTask(taskKey) { current ->
            current.copy(stage = "发布失败", error = message, finished = true, published = false, underReview = false, finishedAt = System.currentTimeMillis())
        }
    }

    fun succeed(underReview: Boolean, taskKey: String? = null) {
        updateTask(taskKey) { current ->
            current.copy(
                stage = if (underReview) "已提交审核" else "发布成功",
                percent = 100,
                finished = true,
                published = !underReview,
                underReview = underReview,
                finishedAt = System.currentTimeMillis(),
            )
        }
    }

    fun clearFinished() {
        mutableTasks.update { list -> list.filterNot { it.finished } }
        if (mutableTasks.value.none { it.taskKey == mutableActiveKey.value }) {
            mutableActiveKey.value = mutableTasks.value.lastOrNull()?.taskKey
        }
    }
}
