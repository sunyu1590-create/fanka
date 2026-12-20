pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "HEIKA-Native-3"

// 壳工程
include(":app")

// 核心基础层
include(":core:data")
include(":core:ui")

// 独立业务特性层（DAG 无环，支持全核并发编译）
include(":feature:apps")
include(":feature:collection")
include(":feature:decor")
include(":feature:detail")
include(":feature:discovery")
include(":feature:exploration")
include(":feature:home")
include(":feature:mall")
include(":feature:messages")
include(":feature:notifications")
include(":feature:profile")
include(":feature:publish")
include(":feature:search")
include(":feature:series")
include(":feature:settings")
include(":feature:topics")
include(":feature:web")
