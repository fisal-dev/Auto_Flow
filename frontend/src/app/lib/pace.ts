/**
 * Keeps a 3D scene from asking for frames faster than the graphics chip can draw them.
 * On a fast screen those requests pile up and the whole page freezes until they are worked off.
 */
export function createPace(gl: WebGLRenderingContext | WebGL2RenderingContext) {
  const gl2 = gl instanceof WebGL2RenderingContext ? gl : null;
  let fence: WebGLSync | null = null;
  let started = 0, total = 0, count = 0;
  return {
    /** True while the last frame is still being drawn. */
    busy(): boolean {
      if (!gl2 || !fence) return false;
      if (gl2.clientWaitSync(fence, 0, 0) === gl2.TIMEOUT_EXPIRED && performance.now() - started < 1000) return true;
      gl2.deleteSync(fence);
      fence = null;
      total += performance.now() - started;
      count += 1;
      return false;
    },
    /** Call right after drawing a frame. */
    sent() {
      if (!gl2) return;
      if (fence) gl2.deleteSync(fence);
      fence = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl2.flush();
      started = performance.now();
    },
    /** Average time per frame over the last 30, or 0 until there are that many. */
    average(): number {
      if (count < 30) return 0;
      const ms = total / count;
      total = count = 0;
      return ms;
    },
  };
}
