import { Directive, ElementRef, forwardRef, HostListener, inject, input } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { formatarDinheiroEdicao, formatarPercentual, lerDinheiro, lerPercentual } from '../dominio';

/**
 * Campo de dinheiro (funciona com [formField] dos Signal Forms):
 * o modelo guarda centavos (inteiro); a tela mostra "1.234,56".
 * Texto inválido vira NaN no modelo, para a validação do formulário apontar.
 */
@Directive({
  selector: 'input[appDinheiro]',
  host: { inputmode: 'decimal', autocomplete: 'off' },
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => CampoDinheiro), multi: true }],
})
export class CampoDinheiro implements ControlValueAccessor {
  private readonly el = inject<ElementRef<HTMLInputElement>>(ElementRef);
  /** Permite valores negativos. */
  readonly permitirNegativo = input(false);
  /** Mostra o campo vazio quando o valor é zero (ex.: valor do lançamento). */
  readonly vazioQuandoZero = input(false);
  private aoMudar: (v: number) => void = () => {};
  private aoTocar: () => void = () => {};

  writeValue(v: number | null | undefined): void {
    if (v == null || Number.isNaN(v)) {
      if (v == null) this.el.nativeElement.value = '';
      return;
    }
    if (lerDinheiro(this.el.nativeElement.value) === v) return; // não reformata enquanto digita
    this.el.nativeElement.value = v === 0 && this.vazioQuandoZero() ? '' : formatarDinheiroEdicao(v);
  }
  registerOnChange(fn: (v: number) => void): void {
    this.aoMudar = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.aoTocar = fn;
  }
  setDisabledState(desabilitado: boolean): void {
    this.el.nativeElement.disabled = desabilitado;
  }

  @HostListener('input')
  protected aoDigitar(): void {
    const texto = this.el.nativeElement.value.trim();
    if (texto === '') return this.aoMudar(0);
    const v = lerDinheiro(texto);
    this.aoMudar(v === null || (!this.permitirNegativo() && v < 0) ? NaN : v);
  }

  @HostListener('blur')
  protected aoSair(): void {
    this.aoTocar();
    const v = lerDinheiro(this.el.nativeElement.value);
    if (v !== null && (this.permitirNegativo() || v >= 0)) this.el.nativeElement.value = formatarDinheiroEdicao(v);
  }
}

/** Campo de percentual: o modelo guarda pontos-base (4,5% = 450). Inválido vira NaN. */
@Directive({
  selector: 'input[appPercentual]',
  host: { inputmode: 'decimal', autocomplete: 'off' },
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => CampoPercentual), multi: true }],
})
export class CampoPercentual implements ControlValueAccessor {
  private readonly el = inject<ElementRef<HTMLInputElement>>(ElementRef);
  private aoMudar: (v: number) => void = () => {};
  private aoTocar: () => void = () => {};

  writeValue(v: number | null | undefined): void {
    if (v == null || Number.isNaN(v)) return;
    if (lerPercentual(this.el.nativeElement.value) === v) return;
    this.el.nativeElement.value = formatarPercentual(v);
  }
  registerOnChange(fn: (v: number) => void): void {
    this.aoMudar = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.aoTocar = fn;
  }
  setDisabledState(desabilitado: boolean): void {
    this.el.nativeElement.disabled = desabilitado;
  }
  @HostListener('input')
  protected aoDigitar(): void {
    const v = lerPercentual(this.el.nativeElement.value);
    this.aoMudar(v ?? NaN);
  }
  @HostListener('blur')
  protected aoSair(): void {
    this.aoTocar();
  }
}
