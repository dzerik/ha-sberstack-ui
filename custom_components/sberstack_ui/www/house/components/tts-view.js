const { define } = await import("../../ui.js" + new URL(import.meta.url).search);
const { SpeechForm } = await import(`./speech-form.js${new URL(import.meta.url).search}`);

export class SberhomeTtsView extends SpeechForm {
  static mode = "tts";
}

define("sberstack-house-tts-view", SberhomeTtsView);
