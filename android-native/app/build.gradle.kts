plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.google.dagger.hilt.android")
    id("com.google.devtools.ksp")
}

// Signing material comes from the environment so nothing secret is committed.
val storeFilePath: String? = System.getenv("HEIKA_KEYSTORE_PATH")
val storePasswordValue: String? = System.getenv("HEIKA_KEYSTORE_PASSWORD")
val keyAliasValue: String? = System.getenv("HEIKA_KEY_ALIAS")
val keyPasswordValue: String? = System.getenv("HEIKA_KEY_PASSWORD")
val hasSigning = !storeFilePath.isNullOrBlank() &&
    !storePasswordValue.isNullOrBlank() &&
    !keyAliasValue.isNullOrBlank() &&
    !keyPasswordValue.isNullOrBlank() &&
    file(storeFilePath).exists()

android {
    namespace = "com.heika.nativeapp"
    compileSdk = 35

    defaultConfig {
        // Retained for upgrade compatibility with known #68 and PR #10 builds.
        applicationId = "com.heika.community"
        minSdk = 26
        targetSdk = 35
        // 每次发布同时递增 versionName 与 versionCode，保证覆盖安装与版本可追溯。
        versionCode = 203
        versionName = "2.40.68"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        buildConfigField("String", "API_BASE_URL", "\"https://moonclean.shop\"")
        buildConfigField("String", "GITHUB_URL", "\"https://github.com/sunyu1590-create/fanka\"")
    }

    signingConfigs {
        if (hasSigning) {
            create("release") {
                storeFile = file(storeFilePath!!)
                storePassword = storePasswordValue
                keyAlias = keyAliasValue
                keyPassword = keyPasswordValue
            }
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }

    packaging {
        resources.excludes += setOf("META-INF/AL2.0", "META-INF/LGPL2.1")
    }

    buildTypes {
        debug { }
        release {
            isMinifyEnabled = false
            isShrinkResources = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            if (hasSigning) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
    }
    testOptions { unitTests.isIncludeAndroidResources = true }
}

dependencies {
    implementation(project(":core:data"))
    implementation(project(":core:ui"))

    implementation(project(":feature:apps"))
    implementation(project(":feature:collection"))
    implementation(project(":feature:decor"))
    implementation(project(":feature:detail"))
    implementation(project(":feature:discovery"))
    implementation(project(":feature:exploration"))
    implementation(project(":feature:home"))
    implementation(project(":feature:mall"))
    implementation(project(":feature:messages"))
    implementation(project(":feature:notifications"))
    implementation(project(":feature:profile"))
    implementation(project(":feature:publish"))
    implementation(project(":feature:search"))
    implementation(project(":feature:series"))
    implementation(project(":feature:settings"))
    implementation(project(":feature:topics"))
    implementation(project(":feature:web"))

    implementation("androidx.core:core-splashscreen:1.0.1")

    implementation("com.google.dagger:hilt-android:2.56.2")
    ksp("com.google.dagger:hilt-compiler:2.56.2")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.10.2")
    debugImplementation("androidx.compose.ui:ui-tooling")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
    androidTestImplementation("androidx.test.espresso:espresso-core:3.6.1")
    androidTestImplementation("androidx.compose.ui:ui-test-junit4")
}