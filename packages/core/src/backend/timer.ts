/** `EXT_disjoint_timer_query_webgl2`, which the DOM typings leave out. */
interface TimerExt {
  readonly TIME_ELAPSED_EXT: number;
  readonly GPU_DISJOINT_EXT: number;
}

/** Queries in flight at most; a pass that finds none free goes untimed that frame. */
const RING = 64;

/**
 * GPU time per pass (ADR-0034): a `TIME_ELAPSED` query around each pass, read back a few
 * frames later. Queries and ring slots are reused, so timing allocates nothing per frame.
 */
export class PassTimer {
  /** Latest milliseconds by pass id. */
  readonly times = new Map<string, number>();
  private readonly queries: (WebGLQuery | null)[] = new Array(RING).fill(null);
  private readonly ids: string[] = new Array(RING).fill('');
  private head = 0;
  private size = 0;
  private open = false;

  private constructor(private readonly ext: TimerExt) {}

  /** A timer for `gl`, or `null` when the context can't time. */
  static create(gl: WebGL2RenderingContext): PassTimer | null {
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExt | null;
    return ext ? new PassTimer(ext) : null;
  }

  /** Read every finished query, oldest first. A disjoint period voids what is in flight. */
  poll(gl: WebGL2RenderingContext): void {
    const disjoint = gl.getParameter(this.ext.GPU_DISJOINT_EXT) as boolean;
    while (this.size > 0) {
      const q = this.queries[this.head] as WebGLQuery;
      if (!disjoint && !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      if (!disjoint) {
        const ns = gl.getQueryParameter(q, gl.QUERY_RESULT) as number;
        this.times.set(this.ids[this.head] as string, ns / 1e6);
      }
      this.head = (this.head + 1) % RING;
      this.size--;
    }
  }

  /** Start timing pass `id`; skipped when every query is in flight. */
  begin(gl: WebGL2RenderingContext, id: string): void {
    if (this.size === RING) return;
    const i = (this.head + this.size) % RING;
    let q = this.queries[i] as WebGLQuery | null;
    if (!q) {
      q = gl.createQuery();
      if (!q) return;
      this.queries[i] = q;
    }
    this.ids[i] = id;
    gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.size++;
    this.open = true;
  }

  /** End the query `begin` started, if it did. */
  end(gl: WebGL2RenderingContext): void {
    if (!this.open) return;
    gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.open = false;
  }

  /** Delete the queries (`live` false after a context loss: they are already gone). */
  dispose(gl: WebGL2RenderingContext, live: boolean): void {
    if (this.open && live) gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    for (const q of this.queries) if (q && live) gl.deleteQuery(q);
    this.queries.fill(null);
    this.times.clear();
    this.size = 0;
    this.open = false;
  }
}
