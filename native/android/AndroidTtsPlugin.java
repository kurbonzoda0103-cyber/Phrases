package app.phrases.learn;

import android.content.Intent;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

/**
 * Системный синтезатор речи Android: список движков и голосов, выбор движка, озвучка.
 * Разрешения не нужны (озвучка не требует доступа к микрофону или файлам).
 */
@CapacitorPlugin(name = "AndroidTts")
public class AndroidTtsPlugin extends Plugin {

    private TextToSpeech tts;
    private boolean ready = false;
    private PluginCall pendingSpeak;
    private String pendingId;

    private final UtteranceProgressListener listener =
        new UtteranceProgressListener() {
            @Override
            public void onStart(String utteranceId) {
                PluginCall c = pendingSpeak;
                if (c != null && utteranceId.equals(pendingId)) {
                    pendingSpeak = null;
                    JSObject r = new JSObject();
                    r.put("started", true);
                    c.resolve(r);
                }
            }

            @Override
            public void onDone(String utteranceId) {}

            @Override
            public void onError(String utteranceId) {
                failPending("Синтезатор речи вернул ошибку");
            }

            @Override
            public void onError(String utteranceId, int errorCode) {
                failPending("Синтезатор речи вернул ошибку " + errorCode);
            }
        };

    private void failPending(String msg) {
        PluginCall c = pendingSpeak;
        pendingSpeak = null;
        if (c != null) c.reject(msg);
    }

    private void onUi(Runnable r) {
        getActivity().runOnUiThread(r);
    }

    @PluginMethod
    public void init(final PluginCall call) {
        String e = call.getString("engine");
        final String engine = (e == null || e.isEmpty()) ? null : e;
        onUi(() -> {
            try {
                shutdownTts();
                tts = new TextToSpeech(
                    getContext(),
                    status -> {
                        if (status == TextToSpeech.SUCCESS && tts != null) {
                            ready = true;
                            tts.setOnUtteranceProgressListener(listener);
                            JSObject r = new JSObject();
                            r.put("ready", true);
                            r.put("engine", tts.getDefaultEngine());
                            call.resolve(r);
                        } else {
                            ready = false;
                            call.reject("Не удалось запустить синтезатор речи");
                        }
                    },
                    engine
                );
            } catch (Exception ex) {
                call.reject("Не удалось запустить синтезатор речи: " + ex.getMessage());
            }
        });
    }

    private void shutdownTts() {
        failPending("Остановлено");
        ready = false;
        if (tts != null) {
            try {
                tts.stop();
                tts.shutdown();
            } catch (Exception ignored) {}
            tts = null;
        }
    }

    @PluginMethod
    public void getEngines(final PluginCall call) {
        onUi(() -> {
            if (!ready || tts == null) {
                call.reject("Синтезатор не готов");
                return;
            }
            JSArray arr = new JSArray();
            String def = tts.getDefaultEngine();
            List<TextToSpeech.EngineInfo> list = tts.getEngines();
            if (list != null) {
                for (TextToSpeech.EngineInfo info : list) {
                    JSObject o = new JSObject();
                    o.put("name", info.name);
                    o.put("label", info.label);
                    o.put("isDefault", info.name.equals(def));
                    arr.put(o);
                }
            }
            JSObject r = new JSObject();
            r.put("engines", arr);
            call.resolve(r);
        });
    }

    @PluginMethod
    public void getVoices(final PluginCall call) {
        onUi(() -> {
            if (!ready || tts == null) {
                call.reject("Синтезатор не готов");
                return;
            }
            JSArray arr = new JSArray();
            try {
                Set<Voice> voices = tts.getVoices();
                if (voices != null) {
                    for (Voice v : voices) {
                        JSObject o = new JSObject();
                        o.put("name", v.getName());
                        o.put("lang", v.getLocale().toLanguageTag());
                        o.put("network", v.isNetworkConnectionRequired());
                        o.put("quality", v.getQuality());
                        arr.put(o);
                    }
                }
            } catch (Exception ignored) {}
            JSObject r = new JSObject();
            r.put("voices", arr);
            call.resolve(r);
        });
    }

    @PluginMethod
    public void speak(final PluginCall call) {
        onUi(() -> {
            if (!ready || tts == null) {
                call.reject("Синтезатор не готов");
                return;
            }
            failPending("Заменено новой озвучкой");
            String text = call.getString("text", "");
            String lang = call.getString("lang", "en-US");
            String voiceName = call.getString("voice");
            Float rate = call.getFloat("rate", 1.0f);
            try {
                boolean voiceSet = false;
                if (voiceName != null && !voiceName.isEmpty()) {
                    Set<Voice> voices = tts.getVoices();
                    if (voices != null) {
                        for (Voice v : voices) {
                            if (v.getName().equals(voiceName)) {
                                voiceSet = tts.setVoice(v) == TextToSpeech.SUCCESS;
                                break;
                            }
                        }
                    }
                }
                if (!voiceSet) {
                    int res = tts.setLanguage(Locale.forLanguageTag(lang));
                    if (res == TextToSpeech.LANG_MISSING_DATA || res == TextToSpeech.LANG_NOT_SUPPORTED) {
                        call.reject("Нет голоса для языка " + lang);
                        return;
                    }
                }
                tts.setSpeechRate(rate == null ? 1.0f : rate);
                pendingId = UUID.randomUUID().toString();
                pendingSpeak = call;
                int r = tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, pendingId);
                if (r != TextToSpeech.SUCCESS) failPending("Не удалось начать озвучку");
            } catch (Exception ex) {
                failPending("Ошибка озвучки: " + ex.getMessage());
            }
        });
    }

    @PluginMethod
    public void stop(final PluginCall call) {
        onUi(() -> {
            failPending("Остановлено");
            if (tts != null) {
                try {
                    tts.stop();
                } catch (Exception ignored) {}
            }
            call.resolve();
        });
    }

    /** Открыть установку голосовых данных. */
    @PluginMethod
    public void openInstall(final PluginCall call) {
        openIntent(call, new Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA));
    }

    /** Открыть системные настройки синтеза речи. */
    @PluginMethod
    public void openSettings(final PluginCall call) {
        openIntent(call, new Intent("com.android.settings.TTS_SETTINGS"));
    }

    private void openIntent(PluginCall call, Intent intent) {
        try {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception ex) {
            call.reject("Не удалось открыть настройки: " + ex.getMessage());
        }
    }

    @Override
    protected void handleOnDestroy() {
        shutdownTts();
        super.handleOnDestroy();
    }
}
