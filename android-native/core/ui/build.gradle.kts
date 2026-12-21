plugins {
    id("com.android.library")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.google.dagger.hilt.android")
    id("com.google.devtools.ksp")
}

android {
    namespace = "com.heika.nativeapp.core.ui"
    compileSdk = 35

    defaultConfig {
        minSdk = 26
    }

    buildFeatures {
        compose = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    api(project(":core:data"))

    val composeBom = platform("androidx.compose:compose-bom:2025.05.01")
    api(composeBom)
    api("androidx.activity:activity-compose:1.10.1")
    api("androidx.lifecycle:lifecycle-runtime-compose:2.9.0")
    api("androidx.lifecycle:lifecycle-viewmodel-compose:2.9.0")
    api("androidx.navigation:navigation-compose:2.9.0")
    api("androidx.compose.ui:ui")
    api("androidx.compose.ui:ui-tooling-preview")
    api("androidx.compose.foundation:foundation")
    api("androidx.compose.material3:material3")
    api("androidx.hilt:hilt-navigation-compose:1.2.0")
    api("androidx.paging:paging-compose:3.3.6")
    api("androidx.exifinterface:exifinterface:1.3.7")
    api("dev.chrisbanes.haze:haze:1.6.10")
    api("com.google.zxing:core:3.5.3")

    api("androidx.media3:media3-exoplayer:1.4.1")
    api("androidx.media3:media3-exoplayer-hls:1.4.1")
    api("androidx.media3:media3-ui:1.4.1")
    api("androidx.media3:media3-datasource:1.4.1")
    api("androidx.media3:media3-database:1.4.1")

    api("io.coil-kt.coil3:coil-compose:3.2.0")
    api("io.coil-kt.coil3:coil-network-okhttp:3.2.0")

    implementation("com.google.dagger:hilt-android:2.56.2")
    ksp("com.google.dagger:hilt-compiler:2.56.2")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.10.2")
}