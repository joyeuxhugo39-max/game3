/**
 * Caméra : tremblement par « trauma » (bruit, décroissance quadratique),
 * zoom dynamique à ressort (punch), recul directionnel et dérive douce.
 */
import { damp, fbm1 } from '../core/math';

export class Camera {
  x = 0;
  y = 0;
  zoom = 1;
  rotation = 0;
  /** Cible de zoom (zoom dynamique lent). */
  baseZoom = 1;
  targetZoom = 1;
  targetX = 0;
  targetY = 0;
  private trauma = 0;
  private sustained = 0;
  private zoomOff = 0;
  private zoomVel = 0;
  private kickX = 0;
  private kickY = 0;
  private kickVX = 0;
  private kickVY = 0;
  shakeX = 0;
  shakeY = 0;
  shakeRot = 0;
  /** Réglage d'accessibilité (0 = aucun tremblement). */
  shakeScale = 1;
  private t = 0;

  /** Ajoute un tremblement ponctuel (0..1). */
  addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  /** Tremblement continu (ex. coffre qui vibre) maintenu tant qu'il est rappelé. */
  sustain(amount: number): void {
    this.sustained = Math.max(this.sustained, amount);
  }

  /** Impulsion de zoom (positive = zoom avant) amortie par un ressort. */
  punch(amount: number): void {
    this.zoomVel += amount * 14;
  }

  /** Recul directionnel. */
  kick(dx: number, dy: number): void {
    this.kickVX += dx * 18;
    this.kickVY += dy * 18;
  }

  update(dt: number): void {
    this.t += dt;
    // ressort du zoom
    const k = 120;
    const c = 14;
    this.zoomVel += (-k * this.zoomOff - c * this.zoomVel) * dt;
    this.zoomOff += this.zoomVel * dt;
    this.kickVX += (-160 * this.kickX - 16 * this.kickVX) * dt;
    this.kickVY += (-160 * this.kickY - 16 * this.kickVY) * dt;
    this.kickX += this.kickVX * dt;
    this.kickY += this.kickVY * dt;

    this.baseZoom = damp(this.baseZoom, this.targetZoom, 3.2, dt);
    this.x = damp(this.x, this.targetX, 3.2, dt);
    this.y = damp(this.y, this.targetY, 3.2, dt);
    this.zoom = this.baseZoom * (1 + this.zoomOff);

    const tr = Math.max(this.trauma, this.sustained);
    const amp = tr * tr * this.shakeScale;
    this.shakeX = fbm1(this.t * 22, 1) * 26 * amp + this.kickX;
    this.shakeY = fbm1(this.t * 22, 7) * 20 * amp + this.kickY;
    this.shakeRot = fbm1(this.t * 16, 13) * 0.02 * amp;
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    this.sustained = 0;
  }

  reset(): void {
    this.trauma = 0;
    this.zoomOff = 0;
    this.zoomVel = 0;
    this.targetZoom = 1;
    this.targetX = 0;
    this.targetY = 0;
  }
}
