const { define } = await import("../../ui.js" + new URL(import.meta.url).search);
const { SpeechForm } = await import(`./speech-form.js${new URL(import.meta.url).search}`);

export class SberhomeTtcView extends SpeechForm {
  static mode = "ttc";
}

define("sberstack-house-ttc-view", SberhomeTtcView);
