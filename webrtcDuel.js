/**
 * Serverless WebRTC P2P Duel Transport
 * Works directly on static hosting (e.g., GitHub Pages) via ICE-complete
 * Invite/Response tokens + dual DataChannels (reliable control + fast state),
 * and browser-compatible MQTT-over-WSS quick room signaling.
 */

import { openMqttSignalChannel } from './mqttSignal.js';
import { isValidCharacterId } from './customGlbFighter.js';

const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(len = 6) {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)];
  }
  return out;
}

export function normalizeRoomCode(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 12);
}

export function roomTopic(roomCode) {
  const clean = normalizeRoomCode(roomCode);
  return `wt-tkd-kyorugi-v1-${clean}`;
}

export function parseNtfySseData(rawEventData) {
  try {
    const outer = JSON.parse(rawEventData);
    if (outer?.event !== 'message' || typeof outer.message !== 'string') {
      return null;
    }
    return JSON.parse(outer.message);
  } catch {
    return null;
  }
}

export function isWebRTCSupported() {
  return typeof globalThis.RTCPeerConnection === 'function';
}

export function encodeSignalToken(prefix, payload) {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  const b64 = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  return `${prefix}:${b64}`;
}

export function decodeSignalToken(token, expectedPrefix = null) {
  const trimmed = String(token || '').trim();
  const idx = trimmed.indexOf(':');
  if (idx <= 0) {
    throw new Error('連線代碼格式不正確，請確認是否完整複製');
  }
  const prefix = trimmed.slice(0, idx);
  if (expectedPrefix && prefix !== expectedPrefix) {
    throw new Error(
      expectedPrefix === 'TKD-OFFER'
        ? '請貼上房主傳來的「TKD-OFFER」邀請碼'
        : '請貼上挑戰者回傳的「TKD-ANSWER」回應碼'
    );
  }
  let b64 = trimmed.slice(idx + 1).replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4 !== 0) b64 += '=';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  const json = new TextDecoder().decode(bytes);
  return { prefix, payload: JSON.parse(json) };
}

function sanitizeRemoteProfile(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const clampStat = (v, fallback) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(10, Math.min(120, n)) : fallback;
  };
  const srcStats = src.stats && typeof src.stats === 'object' ? src.stats : {};
  const srcApp = src.appearance && typeof src.appearance === 'object' ? src.appearance : {};
  const validModes = ['full', 'noHeadgear', 'dobok', 'base'];
  return {
    name: String(src.name || '線上對手').trim().slice(0, 14) || '線上對手',
    belt: String(src.belt || '黑帶二段').trim().slice(0, 16) || '黑帶二段',
    stats: {
      speed: clampStat(srcStats.speed, 75),
      power: clampStat(srcStats.power, 75),
      flexibility: clampStat(srcStats.flexibility, 75),
      stamina: clampStat(srcStats.stamina, 78),
      balance: clampStat(srcStats.balance, 75),
    },
    appearance: {
      characterId: isValidCharacterId(srcApp.characterId) ? srcApp.characterId : 'classic',
      gearMode: validModes.includes(srcApp.gearMode) ? srcApp.gearMode : 'full',
      beltColor: typeof srcApp.beltColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(srcApp.beltColor) ? srcApp.beltColor : '',
      heightScale: Number.isFinite(Number(srcApp.heightScale))
        ? Math.max(0.85, Math.min(1.15, Number(srcApp.heightScale)))
        : 1.0,
    },
  };
}

function validateSdp(sdp, expectedType) {
  if (!sdp || typeof sdp !== 'object' || sdp.type !== expectedType || typeof sdp.sdp !== 'string') {
    throw new Error('連線 SDP 訊號格式不正確');
  }
  return { type: sdp.type, sdp: sdp.sdp };
}

function waitForIceGathering(pc, timeoutMs = 2600) {
  if (pc.iceGatheringState === 'complete') {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      pc.removeEventListener('icegatheringstatechange', onChange);
      resolve();
    };
    const onChange = () => {
      if (pc.iceGatheringState === 'complete') done();
    };
    const timer = setTimeout(done, timeoutMs);
    pc.addEventListener('icegatheringstatechange', onChange);
  });
}

export function createWebRTCDuelSession({
  localProfile,
  rulesConfig = { roundDurationSec: 75 },
  onStatus,
  onConnected,
  onMessage,
  onStateSnapshot,
  onLatency,
  onClose,
}) {
  if (!isWebRTCSupported()) {
    throw new Error('目前瀏覽器不支援 WebRTC 連線功能');
  }

  const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
  const clientId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  let role = null; // 'host' | 'guest'
  let controlCh = null;
  let stateCh = null;
  let remoteProfile = null;
  let pingTimer = null;
  let signalChannel = null;
  let helloTimer = null;
  let closed = false;
  let connectedFired = false;

  function emitStatus(text, stage = 'idle') {
    onStatus?.({ text, stage, role });
  }

  function closeSignalStream() {
    if (helloTimer) {
      clearInterval(helloTimer);
      helloTimer = null;
    }
    if (signalChannel) {
      try {
        signalChannel.close();
      } catch {}
      signalChannel = null;
    }
  }

  function attachControlChannel(ctrl) {
    controlCh = ctrl;
    controlCh.onopen = () => {
      if (connectedFired || closed) return;
      connectedFired = true;
      closeSignalStream();
      emitStatus('P2P 連線已建立！', 'connected');
      pingTimer = setInterval(() => {
        sendControl({ type: 'ping', t: performance.now() });
      }, 2000);
      onConnected?.({ role, remoteProfile, rulesConfig });
    };

    controlCh.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data);
        if (msg.type === 'ping') {
          sendControl({ type: 'pong', t: msg.t });
          return;
        }
        if (msg.type === 'pong') {
          const rtt = Math.max(1, Math.round(performance.now() - msg.t));
          onLatency?.(rtt);
          return;
        }
        onMessage?.(msg);
      } catch {
        // Ignore malformed packet
      }
    };

    controlCh.onclose = () => {
      cleanup('對方已離線或結束連線');
    };
  }

  function attachStateChannel(fast) {
    stateCh = fast;
    stateCh.onmessage = (e) => {
      try {
        const snap = JSON.parse(e.data);
        onStateSnapshot?.(snap);
      } catch {
        // Ignore malformed snapshot
      }
    };
  }

  function wireChannels(ctrl, state) {
    if (ctrl) attachControlChannel(ctrl);
    if (state) attachStateChannel(state);
  }

  pc.onconnectionstatechange = () => {
    const st = pc.connectionState;
    if (st === 'failed' || st === 'disconnected' || st === 'closed') {
      cleanup(st === 'failed' ? 'WebRTC P2P 連線失敗（可能受對稱式 NAT/防火牆阻擋）' : '連線已中斷');
    }
  };

  function sendControl(payload) {
    if (closed || !controlCh || controlCh.readyState !== 'open') return false;
    controlCh.send(JSON.stringify(payload));
    return true;
  }

  function sendSnapshot(snapshot) {
    if (closed) return false;
    const ch = stateCh && stateCh.readyState === 'open' ? stateCh : controlCh;
    if (!ch || ch.readyState !== 'open') return false;
    // Skip frame if buffer backs up
    if (ch.bufferedAmount > 32768) return false;
    ch.send(JSON.stringify(snapshot));
    return true;
  }

  function cleanup(reason = '') {
    if (closed) return;
    closed = true;
    closeSignalStream();
    if (pingTimer) clearInterval(pingTimer);
    pingTimer = null;
    try {
      controlCh?.close();
    } catch {}
    try {
      stateCh?.close();
    } catch {}
    try {
      pc.close();
    } catch {}
    if (reason) emitStatus(reason, 'closed');
    onClose?.(reason);
  }

  async function createHostOffer() {
    role = 'host';
    emitStatus('正在收集本地與 STUN 網路候選位址...', 'gathering');
    const ctrl = pc.createDataChannel('tkd-control', { ordered: true });
    const fast = pc.createDataChannel('tkd-state', { ordered: false, maxRetransmits: 0 });
    wireChannels(ctrl, fast);

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitForIceGathering(pc);

    const token = encodeSignalToken('TKD-OFFER', {
      sdp: pc.localDescription,
      profile: localProfile,
      rulesConfig,
    });
    emitStatus('已產生邀請碼，請複製傳給挑戰者！', 'waiting');
    return token;
  }

  async function acceptOfferAsGuest(offerToken) {
    role = 'guest';
    const { payload } = decodeSignalToken(offerToken, 'TKD-OFFER');
    const remoteSdp = validateSdp(payload?.sdp, 'offer');
    remoteProfile = sanitizeRemoteProfile(payload?.profile);
    if (payload?.rulesConfig && typeof payload.rulesConfig === 'object') {
      const roundDur = Number(payload.rulesConfig.roundDurationSec);
      rulesConfig = {
        roundDurationSec: Number.isFinite(roundDur) ? Math.max(30, Math.min(180, roundDur)) : 75,
      };
    }

    pc.ondatachannel = (ev) => {
      if (ev.channel.label === 'tkd-control') attachControlChannel(ev.channel);
      else if (ev.channel.label === 'tkd-state') attachStateChannel(ev.channel);
    };

    emitStatus('正在建立連線並產生回應碼...', 'gathering');
    await pc.setRemoteDescription(remoteSdp);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await waitForIceGathering(pc);

    const token = encodeSignalToken('TKD-ANSWER', {
      sdp: pc.localDescription,
      profile: localProfile,
    });
    emitStatus('已產生回應碼！請回傳給房主並等待對方確認開戰...', 'waiting');
    return { answerToken: token, hostProfile: remoteProfile, rulesConfig };
  }

  async function acceptAnswerAsHost(answerToken) {
    if (role !== 'host') throw new Error('只有房主端可以接收回應碼');
    const { payload } = decodeSignalToken(answerToken, 'TKD-ANSWER');
    const remoteSdp = validateSdp(payload?.sdp, 'answer');
    remoteProfile = sanitizeRemoteProfile(payload?.profile);
    emitStatus('正在與挑戰者握手連線...', 'connecting');
    await pc.setRemoteDescription(remoteSdp);
    return { guestProfile: remoteProfile };
  }

  async function hostQuickRoom(roomCode) {
    if (typeof globalThis.WebSocket !== 'function') {
      throw new Error('瀏覽器不支援 WebSocket，請改用下方手動代碼連線');
    }
    const clean = normalizeRoomCode(roomCode) || generateRoomCode();
    const baseTopic = roomTopic(clean);
    const offerToken = await createHostOffer();
    let answerApplied = false;

    emitStatus(`房間 ${clean} 正在連線公共信令頻道...`, 'waiting');
    closeSignalStream();

    const connectHostChannel = async () => {
      if (closed || connectedFired || answerApplied) return;
      signalChannel = await openMqttSignalChannel({
        topicFilter: `${baseTopic}/#`,
        clientId: `h-${clientId}`,
        onMessage: async (msg) => {
          if (closed || answerApplied) return;
          if (!msg || msg.senderId === clientId) return;

          if (msg.kind === 'hello') {
            signalChannel?.publish(`${baseTopic}/signal`, {
              kind: 'offer',
              token: offerToken,
              senderId: clientId,
            });
          } else if (msg.kind === 'answer' && msg.token) {
            answerApplied = true;
            try {
              await acceptAnswerAsHost(msg.token);
            } catch (err) {
              answerApplied = false;
              emitStatus(`握手失敗：${err.message}`, 'closed');
            }
          }
        },
        onDisconnect: () => {
          if (!closed && !connectedFired && !answerApplied) {
            setTimeout(() => {
              connectHostChannel().catch(() => {});
            }, 1200);
          }
        },
      });

      signalChannel.publish(`${baseTopic}/signal`, {
        kind: 'offer',
        token: offerToken,
        senderId: clientId,
      });
    };

    await connectHostChannel();

    emitStatus(`房間 ${clean} 等待挑戰者加入（朋友輸入房號或點擊連結即可開戰）`, 'waiting');
    return { roomCode: clean, offerToken };
  }

  async function joinQuickRoom(roomCode, timeoutMs = 15000) {
    const clean = normalizeRoomCode(roomCode);
    if (clean.length < 4) {
      throw new Error('請輸入至少 4 碼的房號');
    }
    const baseTopic = roomTopic(clean);
    if (typeof globalThis.WebSocket !== 'function') {
      throw new Error('瀏覽器不支援 WebSocket，請改用下方手動代碼連線');
    }

    emitStatus(`正在連線信令頻道搜尋房間 ${clean}...`, 'gathering');
    closeSignalStream();

    return new Promise((resolve, reject) => {
      let handledOffer = false;
      let timer = null;

      const finishError = (err) => {
        clearTimeout(timer);
        closeSignalStream();
        reject(err);
      };

      const onSignalMessage = async (msg) => {
        if (closed || handledOffer) return;
        if (!msg || msg.senderId === clientId) return;

        if (msg.kind === 'offer' && msg.token) {
          handledOffer = true;
          clearTimeout(timer);
          if (helloTimer) {
            clearInterval(helloTimer);
            helloTimer = null;
          }
          try {
            const res = await acceptOfferAsGuest(msg.token);
            emitStatus(`已找到房間 ${clean}，正在自動完成雙人握手...`, 'connecting');
            const sent = signalChannel?.publish(`${baseTopic}/signal`, {
              kind: 'answer',
              token: res.answerToken,
              senderId: clientId,
            });
            if (!sent) {
              throw new Error('信令連線已中斷，請重新加入房間');
            }
            resolve({ roomCode: clean, ...res });
          } catch (err) {
            finishError(err);
          }
        }
      };

      openMqttSignalChannel({
        topicFilter: `${baseTopic}/#`,
        clientId: `g-${clientId}`,
        onMessage: onSignalMessage,
      })
        .then((ch) => {
          if (closed) {
            ch.close();
            return;
          }
          signalChannel = ch;
          timer = setTimeout(() => {
            if (!handledOffer && !closed) {
              finishError(new Error(`找不到房間 ${clean} 或房主尚未建立房間`));
            }
          }, timeoutMs);

          const sendHello = () => {
            if (!handledOffer && !closed) {
              signalChannel?.publish(`${baseTopic}/signal`, {
                kind: 'hello',
                senderId: clientId,
              });
            }
          };

          sendHello();
          helloTimer = setInterval(sendHello, 1500);
        })
        .catch((err) => {
          finishError(err);
        });
    });
  }

  return {
    get role() {
      return role;
    },
    get remoteProfile() {
      return remoteProfile;
    },
    createHostOffer,
    acceptOfferAsGuest,
    acceptAnswerAsHost,
    hostQuickRoom,
    joinQuickRoom,
    sendControl,
    sendSnapshot,
    close: () => cleanup('已離開線上房間'),
  };
}
