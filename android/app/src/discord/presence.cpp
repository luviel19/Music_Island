#include <jni.h>
#include <memory>
#include <string>
#include <atomic>
#define DISCORDPP_IMPLEMENTATION
#if __has_include("discordpp.h")
#include "discordpp.h"
#else
#include <discord_partner_sdk/discordpp.h>
#endif

namespace {
// Called from the main looper. Completions from a previous track cannot replace
// the result of a newer request. No JNI objects outlive a call.
std::unique_ptr<discordpp::Client> client;
std::atomic<int> generation{0};
std::atomic<int> outcome{0};

std::string utf8(JNIEnv *env, jbyteArray text) {
    const jsize length = env->GetArrayLength(text);
    std::string bytes(length, '\0');
    if (length) env->GetByteArrayRegion(text, 0, length, reinterpret_cast<jbyte*>(bytes.data()));
    return bytes;
}
}

extern "C" JNIEXPORT void JNICALL
Java_com_luviel_musicisland_DiscordBridge_publish(
    JNIEnv *env, jobject, jlong app, jbyteArray title, jbyteArray artist,
    jbyteArray image, jbyteArray badge, jbyteArray service,
    jbyteArray url, jlong start, jlong end) {
    try {
        const int request = ++generation;
        outcome = 0;
        if (!client) {
            client = std::make_unique<discordpp::Client>();
            client->SetApplicationId(static_cast<uint64_t>(app));
        }
        discordpp::Activity activity;
        activity.SetType(discordpp::ActivityTypes::Listening);
        // Android RPC can display the SDK default "Game" if the name is omitted.
        activity.SetName("Music Island");
        activity.SetDetails(utf8(env,title));
        activity.SetState(utf8(env,artist));
        if (end > start && start > 0) {
            discordpp::ActivityTimestamps times;
            times.SetStart(start);
            times.SetEnd(end);
            activity.SetTimestamps(times);
        }
        const auto cover = utf8(env,image);
        if (!cover.empty()) {
            discordpp::ActivityAssets assets;
            assets.SetLargeImage(cover);
            const auto icon = utf8(env,badge);
            if (!icon.empty()) {
                assets.SetSmallImage(icon);
                assets.SetSmallText(utf8(env,service));
            }
            activity.SetAssets(assets);
        }
        const auto link = utf8(env,url);
        if (!link.empty()) {
            discordpp::ActivityButton button;
            button.SetLabel("Открыть трек");
            button.SetUrl(link);
            activity.AddButton(button);
        }
        discordpp::ActivityButton download;
        download.SetLabel("Скачать Music Island");
        download.SetUrl("https://github.com/luviel19/Music_Island/releases/latest");
        activity.AddButton(download);
        client->UpdateRichPresence(activity,[request](const discordpp::ClientResult &result) {
            if (request == generation.load()) outcome = result.Successful() ? 1 : -1;
        });
    } catch (...) {outcome = -1;}
}

extern "C" JNIEXPORT jint JNICALL
Java_com_luviel_musicisland_DiscordBridge_pump(JNIEnv*, jobject) {
    try {discordpp::RunCallbacks();} catch (...) {outcome = -1;}
    return outcome.load();
}

extern "C" JNIEXPORT void JNICALL
Java_com_luviel_musicisland_DiscordBridge_clear(JNIEnv*, jobject) {
    ++generation;
    outcome = 0;
    try {
        if (client) {
            client->ClearRichPresence();
            discordpp::RunCallbacks();
            client.reset();
        }
    } catch (...) {client.reset();}
}
