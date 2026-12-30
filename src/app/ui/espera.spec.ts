import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { esperaVisivel } from './espera';

describe('esperaVisivel', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const montar = () => {
    const fonte = signal<string | null>(null);
    const visivel = TestBed.runInInjectionContext(() => esperaVisivel(fonte));
    const mudar = (v: string | null) => {
      fonte.set(v);
      TestBed.tick();
    };
    TestBed.tick();
    return { visivel, mudar };
  };

  it('espera curta não aparece', () => {
    const { visivel, mudar } = montar();
    mudar('a');
    vi.advanceTimersByTime(199);
    mudar(null);
    vi.advanceTimersByTime(1000);
    expect(visivel()).toBeNull();
  });
  it('aparece depois de 200 ms, com o texto mais novo, e fica ao menos 400 ms', () => {
    const { visivel, mudar } = montar();
    mudar('a');
    vi.advanceTimersByTime(100);
    mudar('b');
    vi.advanceTimersByTime(100);
    expect(visivel()).toBe('b');
    mudar('c');
    expect(visivel()).toBe('c');
    mudar(null);
    vi.advanceTimersByTime(399);
    expect(visivel()).toBe('c');
    vi.advanceTimersByTime(1);
    expect(visivel()).toBeNull();
  });
  it('depois de muito tempo some na hora; se voltar antes de sumir, continua', () => {
    const { visivel, mudar } = montar();
    mudar('a');
    vi.advanceTimersByTime(250);
    mudar(null);
    mudar('b');
    vi.advanceTimersByTime(5000);
    expect(visivel()).toBe('b');
    mudar(null);
    vi.advanceTimersByTime(0);
    expect(visivel()).toBeNull();
  });
});
