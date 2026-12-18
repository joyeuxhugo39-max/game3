/**
 * Banque de sons enregistrés (D19) : chargés à la demande, décodés une fois, mis en cache.
 *
 * Rien n'est chargé au démarrage. `play` renvoie `null` tant que le fichier n'est pas prêt (il lance alors son
 * chargement) ou s'il est introuvable : l'appelant joue sa version synthétisée à la place. Un fichier absent ou
 * illisible est retenu comme tel et n'est plus redemandé.
 */
export interface SampleOpts {
  gain?: number;
  rate?: number;
  /** Décalage en secondes. */
  delay?: number;
  pan?: number;
  loop?: boolean;
}

type Entry = { state: 'loading' } | { state: 'ready'; buf: AudioBuffer } | { state: 'missing' };

export class SampleBank {
  private entries = new Map<string, Entry>();

  constructor(
    private ctx: AudioContext,
    private dest: AudioNode,
    private base: string,
  ) {}

  /** Lance le chargement (sans attendre). */
  preload(file: string): void {
    if (this.entries.has(file)) return;
    this.entries.set(file, { state: 'loading' });
    fetch(this.base + file)
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.arrayBuffer();
      })
      .then((a) => this.ctx.decodeAudioData(a))
      .then((buf) => this.entries.set(file, { state: 'ready', buf }))
      .catch(() => this.entries.set(file, { state: 'missing' }));
  }

  ready(file: string): boolean {
    return this.entries.get(file)?.state === 'ready';
  }

  /** Joue le fichier s'il est prêt ; sinon lance son chargement et renvoie `null`. */
  play(file: string, o: SampleOpts = {}): AudioBufferSourceNode | null {
    const e = this.entries.get(file);
    if (!e) {
      this.preload(file);
      return null;
    }
    if (e.state !== 'ready') return null;
    const ctx = this.ctx;
    const t = ctx.currentTime + (o.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = e.buf;
    src.loop = !!o.loop;
    src.playbackRate.value = o.rate ?? 1;
    const g = ctx.createGain();
    g.gain.value = o.gain ?? 1;
    let node: AudioNode = src.connect(g);
    if (o.pan) {
      const p = ctx.createStereoPanner();
      p.pan.value = o.pan;
      node = node.connect(p);
    }
    node.connect(this.dest);
    src.start(t);
    return src;
  }
}
