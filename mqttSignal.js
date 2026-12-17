/**
 * Minimal MQTT 3.1.1 over WebSocket (wss://) browser signaling client.
 * Zero external dependencies; works directly from static sites (GitHub Pages, localhost)
 * without triggering CORS blocks on third-party HTTP POST endpoints.
 */

export const SIGNAL_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
];

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function encodeVarInt(len) {
  const out = [];
  let v = len;
  do {
    let digit = v % 128;
    v = Math.floor(v / 128);
    if (v > 0) digit |= 0x80;
    out.push(digit);
  } while (v > 0);
  return out;
}

function encodeUtf8Field(str) {
  const bytes = textEncoder.encode(str);
  return [(bytes.length >> 8) & 0xff, bytes.length & 0xff, ...bytes];
}

export function encodeMqttConnect(clientId, keepAliveSec = 60) {
  const varHeader = [
    0x00, 0x04, 0x4d, 0x51, 0x54, 0x54, // "MQTT"
    0x04, // Protocol Level 4 (3.1.1)
    0x02, // Clean Session
    (keepAliveSec >> 8) & 0xff,
    keepAliveSec & 0xff,
  ];
  const payload = encodeUtf8Field(clientId);
  const rem = encodeVarInt(varHeader.length + payload.length);
  return new Uint8Array([0x10, ...rem, ...varHeader, ...payload]);
}

export function encodeMqttSubscribe(packetId, topicFilter) {
  const varHeader = [(packetId >> 8) & 0xff, packetId & 0xff];
  const payload = [...encodeUtf8Field(topicFilter), 0x00]; // QoS 0
  const rem = encodeVarInt(varHeader.length + payload.length);
  return new Uint8Array([0x82, ...rem, ...varHeader, ...payload]);
}

export function encodeMqttPublish(topic, message, { retain = false } = {}) {
  const topicField = encodeUtf8Field(topic);
  const msgBytes = typeof message === 'string' ? textEncoder.encode(message) : message;
  const rem = encodeVarInt(topicField.length + msgBytes.length);
  const headerByte = 0x30 | (retain ? 0x01 : 0x00);
  const packet = new Uint8Array(1 + rem.length + topicField.length + msgBytes.length);
  let off = 0;
  packet[off++] = headerByte;
  packet.set(rem, off);
  off += rem.length;
  packet.set(topicField, off);
  off += topicField.length;
  packet.set(msgBytes, off);
  return packet;
}

export function encodeMqttPingReq() {
  return new Uint8Array([0xc0, 0x00]);
}

export function encodeMqttDisconnect() {
  return new Uint8Array([0xe0, 0x00]);
}

/**
 * Stateful parser for incoming MQTT 3.1.1 byte chunks over WebSocket.
 */
export function createMqttPacketParser(onPacket) {
  let buf = new Uint8Array(0);

  return function pushChunk(chunk) {
    const incoming = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
    const merged = new Uint8Array(buf.length + incoming.length);
    merged.set(buf, 0);
    merged.set(incoming, buf.length);
    buf = merged;

    while (buf.length >= 2) {
      let multiplier = 1;
      let remLen = 0;
      let idx = 1;
      let completeHeader = true;

      while (true) {
        if (idx >= buf.length) {
          completeHeader = false;
          break;
        }
        const digit = buf[idx++];
        remLen += (digit & 0x7f) * multiplier;
        if ((digit & 0x80) === 0) break;
        multiplier *= 128;
        if (multiplier > 128 * 128 * 128) {
          throw new Error('MQTT packet length malformed');
        }
      }

      if (!completeHeader || buf.length < idx + remLen) break;

      const headerByte = buf[0];
      const packetType = (headerByte >> 4) & 0x0f;
      const body = buf.subarray(idx, idx + remLen);
      buf = buf.subarray(idx + remLen);

      if (packetType === 2 && body.length >= 2) {
        // CONNACK
        onPacket({ type: 'connack', returnCode: body[1] });
      } else if (packetType === 9 && body.length >= 2) {
        // SUBACK
        const packetId = (body[0] << 8) | body[1];
        onPacket({ type: 'suback', packetId });
      } else if (packetType === 13) {
        // PINGRESP
        onPacket({ type: 'pingresp' });
      } else if (packetType === 3 && body.length >= 2) {
        // PUBLISH
        const qos = (headerByte >> 1) & 0x03;
        const retain = (headerByte & 0x01) === 0x01;
        const topicLen = (body[0] << 8) | body[1];
        let cursor = 2 + topicLen;
        if (cursor <= body.length) {
          const topic = textDecoder.decode(body.subarray(2, cursor));
          if (qos > 0) cursor += 2; // skip packetId
          const payloadBytes = body.subarray(Math.min(cursor, body.length));
          const payloadText = textDecoder.decode(payloadBytes);
          onPacket({ type: 'publish', topic, payloadText, retain });
        }
      }
    }
  };
}

function connectSingleBroker({
  brokerUrl,
  clientId,
  topicFilter,
  onMessage,
  onDisconnect,
  connectTimeoutMs = 5000,
}) {
  return new Promise((resolve, reject) => {
    const wsCtor = globalThis.WebSocket;
    if (typeof wsCtor !== 'function') {
      reject(new Error('瀏覽器不支援 WebSocket'));
      return;
    }

    let settled = false;
    let closed = false;
    let keepAliveTimer = null;
    let ws = null;

    const cleanupTimers = () => {
      clearTimeout(timer);
      if (keepAliveTimer) {
        clearInterval(keepAliveTimer);
        keepAliveTimer = null;
      }
    };

    const failConnect = (err) => {
      if (settled) return;
      settled = true;
      cleanupTimers();
      try {
        ws?.close();
      } catch {}
      reject(err);
    };

    const timer = setTimeout(() => {
      failConnect(new Error(`連線信令伺服器逾時 (${brokerUrl})`));
    }, connectTimeoutMs);

    try {
      ws = new wsCtor(brokerUrl, 'mqtt');
      ws.binaryType = 'arraybuffer';
    } catch (err) {
      failConnect(err);
      return;
    }

    const pushChunk = createMqttPacketParser((pkt) => {
      if (closed) return;
      if (pkt.type === 'connack') {
        if (pkt.returnCode !== 0) {
          failConnect(new Error(`信令伺服器拒絕連線 (code=${pkt.returnCode})`));
          return;
        }
        ws.send(encodeMqttSubscribe(1, topicFilter));
      } else if (pkt.type === 'suback') {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          keepAliveTimer = setInterval(() => {
            if (!closed && ws.readyState === wsCtor.OPEN) {
              try {
                ws.send(encodeMqttPingReq());
              } catch {}
            }
          }, 25000);
          resolve({
            brokerUrl,
            publish(topic, jsonObjOrText, options = {}) {
              if (closed || ws.readyState !== wsCtor.OPEN) return false;
              const raw = typeof jsonObjOrText === 'string' ? jsonObjOrText : JSON.stringify(jsonObjOrText);
              ws.send(encodeMqttPublish(topic, raw, options));
              return true;
            },
            close() {
              if (closed) return;
              closed = true;
              cleanupTimers();
              try {
                if (ws.readyState === wsCtor.OPEN) {
                  ws.send(encodeMqttDisconnect());
                }
              } catch {}
              try {
                ws.close();
              } catch {}
            },
          });
        }
      } else if (pkt.type === 'publish') {
        if (!pkt.payloadText) return;
        try {
          const parsed = JSON.parse(pkt.payloadText);
          onMessage?.(parsed, pkt);
        } catch {
          // Ignore non-JSON or cleared messages
        }
      }
    });

    ws.addEventListener('open', () => {
      if (closed) return;
      ws.send(encodeMqttConnect(clientId, 60));
    });

    ws.addEventListener('message', async (ev) => {
      if (closed) return;
      try {
        if (ev.data instanceof ArrayBuffer) {
          pushChunk(new Uint8Array(ev.data));
        } else if (typeof Blob === 'function' && ev.data instanceof Blob) {
          pushChunk(new Uint8Array(await ev.data.arrayBuffer()));
        } else if (ArrayBuffer.isView(ev.data)) {
          pushChunk(new Uint8Array(ev.data.buffer, ev.data.byteOffset, ev.data.byteLength));
        }
      } catch {
        // Ignore malformed frame
      }
    });

    ws.addEventListener('error', () => {
      if (!settled) {
        failConnect(new Error(`無法連線信令節點 (${brokerUrl})`));
      }
    });

    ws.addEventListener('close', () => {
      cleanupTimers();
      if (!settled) {
        failConnect(new Error(`信令連線已關閉 (${brokerUrl})`));
      } else if (!closed) {
        closed = true;
        onDisconnect?.();
      }
    });
  });
}

/**
 * Connects and subscribes to an MQTT signal topic, trying verified public WSS brokers
 * in priority order (or falling back seamlessly if one is blocked on a user's network).
 */
export async function openMqttSignalChannel({
  topicFilter,
  clientId,
  onMessage,
  onDisconnect,
  brokers = SIGNAL_BROKERS,
}) {
  let lastErr = null;
  for (let i = 0; i < brokers.length; i++) {
    const brokerUrl = brokers[i];
    const perBrokerId = `${clientId}-${i}-${Math.random().toString(36).slice(2, 5)}`;
    try {
      return await connectSingleBroker({
        brokerUrl,
        clientId: perBrokerId,
        topicFilter,
        onMessage,
        onDisconnect,
      });
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('所有公共 WebSocket 信令伺服器目前皆無法連線');
}
