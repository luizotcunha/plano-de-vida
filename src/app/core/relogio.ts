import { Injectable } from '@angular/core';
import { dataLocal, DataISO } from '../dominio';

/** Único lugar que lê o relógio; o domínio recebe "hoje" como parâmetro. */
@Injectable({ providedIn: 'root' })
export class Relogio {
  hoje(): DataISO {
    return dataLocal(new Date());
  }
  agoraISO(): string {
    return new Date().toISOString();
  }
  agoraMs(): number {
    return Date.now();
  }
}
