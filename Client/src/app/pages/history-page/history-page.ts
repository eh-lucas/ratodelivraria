import { Component, HostListener, OnInit } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { Router } from '@angular/router';
import { TranslatePipe } from '../../i18n/translate-pipe';
import { PluralPipe } from '../../i18n/plural-pipe';
import { AuthRequiredComponent } from '../../components/auth-required/auth-required';
import { AuthService } from '../../services/auth-service';
import {
  TransactionService,
  TransactionHistory,
  TransactionDetail,
} from '../../services/transaction-service';
import { formatBrl } from '../../utils/format-price';
import { environment } from '../../../environments/environment';

interface ParsedInput {
  type: 'cart' | 'single' | 'unknown';
  description: string;
  isbns: string[];
}

@Component({
  selector: 'app-history-page',
  standalone: true,
  imports: [TranslatePipe, PluralPipe, CommonModule, DatePipe, AuthRequiredComponent],
  templateUrl: './history-page.html',
  styleUrl: './history-page.scss',
})
export class HistoryPage implements OnInit {
  readonly creditsEnabled = environment.creditsEnabled;
  transactions: TransactionHistory[] = [];
  isLoading = false;
  errorMessage = '';

  // Modal de detalhes
  detail: TransactionDetail | null = null;
  detailLoading = false;

  /** Histórico é da pessoa. Sem sessão não há o que mostrar nem o que pedir. */
  isAuthenticated = false;

  constructor(private service: TransactionService, private auth: AuthService, private router: Router) {}

  ngOnInit(): void {
    this.isAuthenticated = this.auth.isAuthenticated();

    // Sem a guarda, a tela abria e disparava a chamada só para levar 401 — e a
    // pessoa via "Erro ao carregar histórico" onde devia ver um convite a entrar.
    if (this.isAuthenticated) {
      this.load();
    }
  }

  load(): void {
    this.isLoading = true;
    this.errorMessage = '';
    this.service.listMyHistory(50).subscribe({
      next: list => {
        this.transactions = list;
        this.isLoading = false;
      },
      error: err => {
        this.errorMessage = err?.error?.error || 'Erro ao carregar histórico.';
        this.isLoading = false;
      },
    });
  }

  openDetail(t: TransactionHistory): void {
    this.detail = null;
    this.detailLoading = true;
    this.service.getDetail(t.id).subscribe({
      next: d => {
        this.detail = d;
        this.detailLoading = false;
      },
      error: () => {
        this.detailLoading = false;
      },
    });
  }

  closeDetail(): void {
    this.detail = null;
    this.detailLoading = false;
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.detail || this.detailLoading) this.closeDetail();
  }

  searchAgain(parsed: ParsedInput, event?: MouseEvent): void {
    event?.stopPropagation();
    if (parsed.isbns.length === 0) return;
    this.closeDetail();
    this.router.navigate(['/resultado'], { queryParams: { isbn: parsed.isbns } });
  }

  // Diferencia carrinho de consulta unitária. Backend salva { isbn, isCart } por transação.
  // Mesmo no carrinho, cada livro vira uma transação separada — o flag isCart indica o contexto.
  parseInput(json: string): ParsedInput {
    if (!json) return { type: 'unknown', description: '—', isbns: [] };

    try {
      const data = JSON.parse(json);

      if (data?.isbn) {
        return {
          type: data.isCart ? 'cart' : 'single',
          description: `ISBN ${data.isbn}`,
          isbns: [data.isbn],
        };
      }
      if (data?.title) {
        return { type: 'single', description: data.title, isbns: [] };
      }

      return { type: 'unknown', description: '—', isbns: [] };
    } catch {
      return { type: 'unknown', description: '—', isbns: [] };
    }
  }

  formatPrice(price?: number): string {
    return formatBrl(price);
  }
}
