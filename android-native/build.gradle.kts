plugins {
    id("com.android.application") version "8.10.1" apply false
    id("org.jetbrains.kotlin.android") version "2.1.20" apply false
    id("org.jetbrains.kotlin.plugin.compose") version "2.1.20" apply false
    id("com.google.dagger.hilt.android") version "2.56.2" apply false
    id("com.google.devtools.ksp") version "2.1.20-1.0.32" apply false
}

// 为全部启用 Compose 插件的模块统一挂载稳定类型配置，提升强跳过命中率（零视觉改动）。
val stabilityConfigFile = rootProject.layout.projectDirectory.file("compose_compiler_config.conf")
subprojects {
    plugins.withId("org.jetbrains.kotlin.plugin.compose") {
        extensions.configure<org.jetbrains.kotlin.compose.compiler.gradle.ComposeCompilerGradlePluginExtension>("composeCompiler") {
            stabilityConfigurationFiles.add(stabilityConfigFile)
        }
    }
}
