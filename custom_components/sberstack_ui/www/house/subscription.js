/** Владелец подписки — текущий экземпляр страницы, включая поздний ответ HA. */
export function subscribe(host, type, receive) {
  let owner;
  let stop;
  const disconnect = () => {
    owner = null;
    const unsubscribe = stop;
    stop = null;
    unsubscribe?.();
  };
  host.addController({
    hostConnected() { host.requestUpdate(); },
    hostDisconnected: disconnect,
    async hostUpdated() {
      const connection = host.hass?.connection;
      if (!host.isConnected || !connection || owner?.connection === connection) return;
      disconnect();
      const session = owner = {connection};
      try {
        const unsubscribe = await connection.subscribeMessage(event => {
          if (owner === session) receive(event);
        }, {type});
        if (owner === session) stop = unsubscribe;
        else unsubscribe();
      } catch {
        if (owner === session) host._error = "Не удалось подключиться к журналу SberHome.";
      }
    },
  });
}
