/** Изображение запрашивается у HA только при появлении в области просмотра. */
const { LitElement, html, css, base, define } = await import("../../ui.js" + new URL(import.meta.url).search);

class DeviceImage extends LitElement {
  static properties = {
    hass: {attribute: false}, deviceId: {attribute: false}, field: {attribute: false},
    _src: {state: true}, _visible: {state: true},
  };

  static styles = [base, css`
    :host { display: grid; place-items: center; overflow: hidden; }
    img { width: 100%; height: 100%; object-fit: var(--fit, contain); }
  `];

  connectedCallback() {
    super.connectedCallback();
    this._observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        this._visible = true;
        this._observer.disconnect();
      }
    });
    this._observer.observe(this);
  }

  disconnectedCallback() {
    this._observer.disconnect();
    this._request = null;
    this._visible = false;
    this._src = "";
    super.disconnectedCallback();
  }

  willUpdate(changed) {
    if (!changed.has("_visible") && !changed.has("deviceId") && !changed.has("field") &&
        (!changed.has("hass") || changed.get("hass")?.user?.id === this.hass?.user?.id)) return;
    this._src = "";
    this._request = null;
    if (this.isConnected && this._visible && this.deviceId && this.field && this.hass?.user?.is_admin) {
      this._load();
    }
  }

  async _load() {
    const request = this._request = Symbol();
    try {
      const result = await this.hass.callWS({
        type: "sberhome/device_image", device_id: this.deviceId, field: this.field,
      });
      if (request === this._request && /^image\/(png|jpeg|webp|gif|avif)$/.test(result.type)) {
        this._src = "data:" + result.type + ";base64," + result.data;
      }
    } catch { /* Оставляем локальную иконку категории. */ }
  }

  render() {
    return this._src
      ? html`<img alt="" src=${this._src} @error=${() => { this._src = ""; }}>`
      : html`<slot></slot>`;
  }
}

define("sberstack-house-image", DeviceImage);
