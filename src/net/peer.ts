const endpoint = '/api/cvs/rooms';

async function request<T>(path: string, method: string, token?: string, body?: object): Promise<T> {
  const response = await fetch(endpoint + path, {
    method,
    keepalive: method === 'DELETE',
    headers: { ...(token ? { Authorization: token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(5000),
  });
  const value = await response.json().catch(() => { throw new Error('The CVS room service is unavailable.'); });
  if (!response.ok) throw new Error(value.error ?? 'Could not connect to the room.');
  return value as T;
}

export class OnlinePeer {
  readonly connection = new RTCPeerConnection();
  private channel?: RTCDataChannel;
  private code?: string;
  private token?: string;
  private poll?: ReturnType<typeof setTimeout>;
  private deadline?: ReturnType<typeof setTimeout>;
  private closed = false;
  onOpen?: () => void;
  onClose?: (message: string) => void;
  onMessage?: (message: unknown) => void;

  constructor() {
    this.connection.ondatachannel = ({ channel }) => this.attach(channel);
    this.connection.onconnectionstatechange = () => {
      if (this.connection.connectionState === 'failed' || this.connection.connectionState === 'closed') this.lost();
    };
  }

  private attach(channel: RTCDataChannel) {
    this.channel = channel;
    channel.onopen = () => { clearTimeout(this.deadline); this.onOpen?.(); };
    channel.onclose = () => this.lost();
    channel.onerror = () => this.lost();
    channel.onmessage = ({ data }) => {
      if (typeof data !== 'string' || data.length > 100_000) return;
      let payload: unknown;
      try { payload = JSON.parse(data); } catch { return; }
      this.onMessage?.(payload);
    };
  }

  private async local(description: RTCSessionDescriptionInit): Promise<RTCSessionDescription> {
    await this.connection.setLocalDescription(description);
    if (this.connection.iceGatheringState !== 'complete') {
      await new Promise<void>((resolve, reject) => {
        const change = () => { if (this.connection.iceGatheringState === 'complete') finish(); };
        const finish = (error?: Error) => {
          clearTimeout(timeout);
          this.connection.removeEventListener('icegatheringstatechange', change);
          if (error) reject(error); else resolve();
        };
        const timeout = setTimeout(() => this.connection.localDescription?.sdp.includes('a=candidate:') ? finish() : finish(new Error('Could not gather connection details.')), 12000);
        this.connection.addEventListener('icegatheringstatechange', change);
        change();
      });
    }
    return this.connection.localDescription!;
  }

  private async configureIce() {
    const config = await request<RTCConfiguration>('/ice', 'GET');
    this.connection.setConfiguration(config);
  }

  private lan = false;

  private readLanCode(code: string, type: 'offer' | 'answer'): RTCSessionDescriptionInit {
    const prefix = 'CVS-LAN-1-' + type + '-';
    if (code.length <= 100000 && code.startsWith(prefix)) {
      try {
        const sdp = atob(code.slice(prefix.length));
        if (sdp.startsWith('v=0')) return { type, sdp };
      } catch { /* Show the pairing instruction below. */ }
    }
    throw new Error('Paste the complete CVS LAN ' + type + ' code.');
  }

  async hostLan() {
    this.lan = true;
    this.attach(this.connection.createDataChannel('cvs'));
    const offer = await this.local(await this.connection.createOffer());
    return 'CVS-LAN-1-offer-' + btoa(offer.sdp);
  }

  async joinLan(invite: string) {
    this.lan = true;
    await this.connection.setRemoteDescription(this.readLanCode(invite, 'offer'));
    const answer = await this.local(await this.connection.createAnswer());
    return 'CVS-LAN-1-answer-' + btoa(answer.sdp);
  }

  async finishLan(reply: string) {
    await this.connection.setRemoteDescription(this.readLanCode(reply, 'answer'));
    this.watchConnection();
  }

  async host(): Promise<string> {
    await this.configureIce();
    this.attach(this.connection.createDataChannel('cvs'));
    const offer = await this.local(await this.connection.createOffer());
    const { code, token } = await request<{ code: string; token: string }>('', 'POST', undefined, offer);
    this.code = code;
    this.token = token;
    if (this.closed) { this.releaseRoom(); throw new Error('Room cancelled.'); }
    const check = async () => {
      if (this.closed) return;
      try {
        const { answer } = await request<{ answer?: RTCSessionDescriptionInit }>(`/${code}/answer`, 'GET', token);
        if (this.closed) return;
        if (answer) {
          await this.connection.setRemoteDescription(answer);
          this.watchConnection();
        } else this.poll = setTimeout(() => void check(), 300);
      } catch (error) {
        this.lost(error instanceof Error ? error.message : undefined);
      }
    };
    this.poll = setTimeout(() => void check(), 300);
    return code;
  }

  async join(code: string) {
    await this.configureIce();
    this.code = code;
    const { offer, token } = await request<{ offer: RTCSessionDescriptionInit; token: string }>(`/${code}/join`, 'POST');
    this.token = token;
    if (this.closed) { this.releaseRoom(); return; }
    await this.connection.setRemoteDescription(offer);
    const answer = await this.local(await this.connection.createAnswer());
    await request(`/${code}/answer`, 'POST', token, answer);
    this.watchConnection();
  }

  private watchConnection() {
    if (!this.closed && this.channel?.readyState !== 'open') {
      this.deadline = setTimeout(() => this.lost(this.lan ? 'LAN connection failed. Use the same network and check that it allows devices to reach each other.' : 'Could not connect to the other player. Check the room server’s TURN relay.'), 12_000);
    }
  }

  send(message: object, realtime = false): boolean {
    const channel = this.channel;
    if (channel?.readyState !== 'open' || (realtime && channel.bufferedAmount > 64_000)) return false;
    channel.send(JSON.stringify(message));
    return true;
  }

  private lost(message = 'The other player disconnected.') {
    if (this.closed) return;
    this.close();
    this.onClose?.(message);
  }

  private releaseRoom() {
    if (this.code && this.token) void request(`/${this.code}`, 'DELETE', this.token).catch(() => {});
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.poll);
    clearTimeout(this.deadline);
    this.channel?.close();
    this.connection.close();
    this.releaseRoom();
  }
}
