import { Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Subject, Subscription, debounceTime, distinctUntilChanged, switchMap } from 'rxjs';
import { TranslatePipe } from '../../i18n/translate-pipe';
import { CartService } from '../../services/cart-service';
import { CatalogService, CatalogSuggestion } from '../../services/catalog-service';

@Component({
  selector: 'app-home-page',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslatePipe, RouterLink],
  templateUrl: './home-page.html',
  styleUrl: './home-page.scss',
})
export class HomePage implements OnInit, OnDestroy {
  /** Quantidade real de livrarias consultadas. */
  providerCount = 0;

  // Busca rápida direto do hero
  query = '';
  suggestions: CatalogSuggestion[] = [];
  suggestionsOpen = false;
  resolvingId: number | null = null;
  searchError = '';

  private readonly nameQuery$ = new Subject<string>();
  private nameQuerySub?: Subscription;

  @ViewChild('heroSearchForm') heroSearchForm?: ElementRef;

  /**
   * Arredondado para baixo na dezena ("mais de 60"): o número exato muda quando
   * lojas saem do ar, e uma promessa redonda envelhece melhor que uma exata.
   */
  get providerCountRounded(): number {
    return Math.floor(this.providerCount / 10) * 10;
  }

  get isSearchingByName(): boolean {
    const raw = this.normalizeIsbn(this.query);
    return raw.length > 0 && !/^\d{9}[\dXx]$|^\d{13}$/.test(raw) && !/^\d+$/.test(raw);
  }

  get canSubmit(): boolean {
    if (this.isSearchingByName) return this.suggestions.length > 0;
    return this.normalizeIsbn(this.query).length > 0;
  }

  constructor(
    private cartService: CartService,
    private catalogService: CatalogService,
    private router: Router,
  ) {}

  ngOnInit(): void {
    this.cartService.getActiveProviders().subscribe({
      next: list => (this.providerCount = list.length),
      error: () => (this.providerCount = 0),
    });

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
  }

  ngOnDestroy(): void {
    this.nameQuerySub?.unsubscribe();
  }

  onQueryChange(): void {
    this.searchError = '';
    if (!this.isSearchingByName) {
      this.suggestions = [];
      this.suggestionsOpen = false;
      return;
    }
    this.nameQuery$.next(this.query.trim());
  }

  submitQuickSearch(): void {
    if (this.isSearchingByName) {
      if (this.suggestions.length > 0) this.selectSuggestion(this.suggestions[0]);
      return;
    }

    const isbn = this.normalizeIsbn(this.query);
    if (!isbn) return;
    this.goToResult(isbn);
  }

  selectSuggestion(s: CatalogSuggestion): void {
    this.searchError = '';

    if (s.isbn) {
      this.goToResult(s.isbn);
      return;
    }

    this.resolvingId = s.id;
    this.catalogService.resolveIsbn(s.id).subscribe(result => {
      this.resolvingId = null;
      if (result.found && result.isbn) {
        this.goToResult(result.isbn);
      } else {
        this.searchError = result.error || 'Não foi possível identificar o ISBN deste título.';
      }
    });
  }

  private goToResult(isbn: string): void {
    this.suggestionsOpen = false;
    this.router.navigate(['/resultado'], { queryParams: { isbn } });
  }

  private normalizeIsbn(raw: string): string {
    return raw.replace(/[\s-]/g, '').trim();
  }

  @HostListener('document:click', ['$event'])
  onDocClick(e: MouseEvent): void {
    if (this.suggestionsOpen && this.heroSearchForm && !this.heroSearchForm.nativeElement.contains(e.target)) {
      this.suggestionsOpen = false;
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.suggestionsOpen = false;
  }
}
