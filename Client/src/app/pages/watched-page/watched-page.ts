import { Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subject, Subscription, debounceTime, distinctUntilChanged, switchMap } from 'rxjs';
import { WatchedService, WatchedBook, WatchRule } from '../../services/watched-service';
import { CatalogService, CatalogSuggestion } from '../../services/catalog-service';
import { TranslatePipe } from '../../i18n/translate-pipe';
import { I18nService } from '../../i18n/i18n-service';
import { AuthRequiredComponent } from '../../components/auth-required/auth-required';
import { AuthService } from '../../services/auth-service';
import { formatBrl } from '../../utils/format-price';

@Component({
  selector: 'app-watched-page',
  standalone: true,
  imports: [TranslatePipe, CommonModule, FormsModule, DatePipe, AuthRequiredComponent],
  templateUrl: './watched-page.html',
  styleUrl: './watched-page.scss',
})
export class WatchedPage implements OnInit, OnDestroy {
  /**
   * Observar livros depende de conta: a lista é de uma pessoa, e o aviso de preço
   * vai para o e-mail dela. Sem sessão, a tela convida a entrar em vez de mostrar
   * uma lista que não pertence a ninguém.
   */
  isAuthenticated = false;

  readonly Rule = WatchRule;

  items: WatchedBook[] = [];
  loading = false;
  loadError = '';

  // Form
  showForm = false;
  newIsbn = '';
  newTitle = '';
  newRule: WatchRule = WatchRule.PercentDrop;
  newTargetPrice: number | null = null;
  newDropPercent = 15;
  formError = '';
  saving = false;

  // Autocomplete por nome no formulário
  suggestions: CatalogSuggestion[] = [];
  suggestionsOpen = false;
  resolvingSuggestionId: number | null = null;
  private readonly nameQuery$ = new Subject<string>();
  private nameQuerySub?: Subscription;

  // Confirmação inline de remoção (substitui window.confirm)
  confirmingRemoveId: number | null = null;

  @ViewChild('isbnField') isbnField?: ElementRef;

  private sub?: Subscription;

  constructor(
    private service: WatchedService,
    private catalogService: CatalogService,
    private auth: AuthService,
    private i18n: I18nService,
  ) {}

  ngOnInit(): void {
    this.isAuthenticated = this.auth.isAuthenticated();
    this.sub = this.service.items$.subscribe(list => (this.items = list));

    this.nameQuerySub = this.nameQuery$
      .pipe(
        debounceTime(250),
        distinctUntilChanged(),
        switchMap(term => this.catalogService.suggest(term)),
      )
      .subscribe(list => {
        this.suggestions = list;
        this.suggestionsOpen = list.length > 0;
      });

    if (this.isAuthenticated) this.recarregar();
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    this.nameQuerySub?.unsubscribe();
  }

  private recarregar(): void {
    this.loading = true;
    this.loadError = '';
    this.service.load().subscribe({
      next: list => {
        this.loading = false;
        // Se ainda não há nenhum livro observado, já abre o formulário para a
        // pessoa não ficar procurando onde adicionar.
        if (list.length === 0) this.showForm = true;
      },
      error: () => {
        this.loading = false;
        this.loadError = 'Não foi possível carregar sua lista. Tente novamente.';
      },
    });
  }

  openForm(): void {
    this.showForm = true;
    this.formError = '';
    this.newIsbn = '';
    this.newTitle = '';
    this.suggestions = [];
    this.suggestionsOpen = false;
    this.newRule = WatchRule.PercentDrop;
    this.newTargetPrice = null;
    this.newDropPercent = 15;
  }

  cancelForm(): void {
    this.showForm = false;
    this.formError = '';
    this.suggestions = [];
    this.suggestionsOpen = false;
  }

  get isSearchingByName(): boolean {
    const raw = this.newIsbn.replace(/[\s-]/g, '').trim();
    return raw.length > 0 && !/^\d{9}[\dXx]$|^\d{13}$/.test(raw) && !/^\d+$/.test(raw);
  }

  onIsbnInput(): void {
    this.formError = '';
    this.newTitle = '';

    if (!this.isSearchingByName) {
      this.suggestions = [];
      this.suggestionsOpen = false;
      return;
    }

    this.nameQuery$.next(this.newIsbn.trim());
  }

  selectSuggestion(s: CatalogSuggestion): void {
    this.formError = '';
    if (s.isbn) {
      this.newIsbn = s.isbn;
      this.newTitle = s.title;
      this.suggestions = [];
      this.suggestionsOpen = false;
      return;
    }

    this.resolvingSuggestionId = s.id;
    this.catalogService.resolveIsbn(s.id).subscribe(result => {
      this.resolvingSuggestionId = null;
      if (result.found && result.isbn) {
        this.newIsbn = result.isbn;
        this.newTitle = result.title || s.title;
        this.suggestions = [];
        this.suggestionsOpen = false;
      } else {
        this.formError = result.error || 'Não foi possível identificar o ISBN deste título.';
      }
    });
  }

  @HostListener('document:click', ['$event'])
  onDocClick(e: MouseEvent): void {
    if (this.suggestionsOpen && this.isbnField && !this.isbnField.nativeElement.contains(e.target)) {
      this.suggestionsOpen = false;
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.suggestionsOpen = false;
    this.confirmingRemoveId = null;
  }

  submit(): void {
    if (this.isSearchingByName && this.suggestions.length > 0) {
      this.selectSuggestion(this.suggestions[0]);
      return;
    }

    const isbn = this.newIsbn.replace(/[\s-]/g, '').toUpperCase();

    if (!/^\d{9}[\dX]$|^\d{13}$/.test(isbn)) {
      this.formError = 'Informe um ISBN de 10 ou 13 dígitos.';
      return;
    }
    if (this.newRule === WatchRule.TargetPrice && (this.newTargetPrice == null || this.newTargetPrice <= 0)) {
      this.formError = 'Informe um preço-alvo válido.';
      return;
    }

    this.saving = true;
    this.service.add([{
      isbn,
      title: this.newTitle || undefined,
      rule: this.newRule,
      targetPrice: this.newRule === WatchRule.TargetPrice ? this.newTargetPrice! : undefined,
      dropPercent: this.newDropPercent,
    }]).subscribe({
      next: resultado => {
        this.saving = false;
        // Recusa parcial vem com motivo do servidor — teto de 20 atingido, ISBN
        // inválido. Mostrar o motivo dele é melhor que inventar um aqui.
        const recusa = resultado.rejected[0];
        if (recusa) {
          this.formError = recusa.reason;
          return;
        }
        this.showForm = false;
      },
      error: () => {
        this.saving = false;
        this.formError = 'Não foi possível salvar. Tente novamente.';
      },
    });
  }

  askRemove(item: WatchedBook): void {
    this.confirmingRemoveId = item.id;
  }

  cancelRemove(): void {
    this.confirmingRemoveId = null;
  }

  confirmRemove(item: WatchedBook): void {
    this.confirmingRemoveId = null;
    this.loadError = '';
    this.service.remove(item.id).subscribe({
      error: () => {
        this.loadError = 'Não foi possível remover o livro. Tente novamente.';
      },
    });
  }

  togglePause(item: WatchedBook): void {
    this.loadError = '';
    this.service.togglePause(item).subscribe({
      error: () => {
        this.loadError = 'Não foi possível atualizar o status. Tente novamente.';
      },
    });
  }

  ruleLabel(w: WatchedBook): string {
    if (w.rule === WatchRule.TargetPrice) {
      return `${this.i18n.t('alvo')} ${formatBrl(w.targetPrice ?? 0)}`;
    }
    return `${this.i18n.t('queda de')} ${w.dropPercent}%`;
  }

  formatPrice(v?: number | null): string {
    return formatBrl(v);
  }

  /**
   * A variação desde a varredura anterior, em reais. Null quando ainda não há
   * dois pontos para comparar — e aí a tela não desenha seta nenhuma, em vez de
   * desenhar uma seta de zero que pareceria "não mudou".
   */
  delta(w: WatchedBook): number | null {
    if (w.lastPrice == null || w.previousPrice == null) return null;
    return w.lastPrice - w.previousPrice;
  }

  /** O preço de hoje empata com o melhor do mês? É isso que faz a queda valer. */
  isMelhorDoMes(w: WatchedBook): boolean {
    return w.lastPrice != null && w.lowestPrice30d != null && w.lastPrice <= w.lowestPrice30d;
  }
}
