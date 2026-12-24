plugins {
    id("com.android.library")
    id("org.jetbrains.kotlin.android")
    id("com.google.dagger.hilt.android")
    id("com.google.devtools.ksp")
}

android {
    namespace = "com.heika.nativeapp.core.data"
    compileSdk = 35

    defaultConfig {
        minSdk = 26
        buildConfigField("String", "API_BASE_URL", "\"https://heika.cloud\"")
        buildConfigField("String", "GITHUB_URL", "\"https://github.com/sunyu1590-create/fanka\"")
        buildConfigField("String", "VERSION_NAME", "\"2.41.09\"")
        buildConfigField("int", "VERSION_CODE", "244")
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

ksp { arg("room.schemaLocation", "$projectDir/schemas") }

dependencies {
    api("androidx.core:core-ktx:1.16.0")
    api("androidx.lifecycle:lifecycle-runtime-ktx:2.9.0")
    api("com.squareup.retrofit2:retrofit:2.11.0")
    api("com.squareup.okhttp3:okhttp:4.12.0")
    api("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
    api("androidx.room:room-runtime:2.7.1")
    api("androidx.room:room-ktx:2.7.1")
    ksp("androidx.room:room-compiler:2.7.1")
    api("androidx.paging:paging-runtime-ktx:3.3.6")
    api("androidx.datastore:datastore-preferences:1.1.7")
    api("androidx.work:work-runtime-ktx:2.10.1")
    implementation("androidx.media3:media3-transformer:1.4.1")
    implementation("androidx.media3:media3-effect:1.4.1")
    implementation("androidx.media3:media3-common:1.4.1")

    implementation("com.google.dagger:hilt-android:2.56.2")
    ksp("com.google.dagger:hilt-compiler:2.56.2")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.10.2")
}