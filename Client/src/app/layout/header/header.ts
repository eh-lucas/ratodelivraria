import { Component, EventEmitter, OnDestroy, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { UserMenuComponent } from '../user-menu/user-menu';
import { UserService, UserCredits } from '../../services/user-service';
import { TranslatePipe } from '../../i18n/translate-pipe';
import { I18nService } from '../../i18n/i18n-service';
import { AuthService } from '../../services/auth-service';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [TranslatePipe, CommonModule, RouterLink, UserMenuComponent],
  templateUrl: './header.html',
  styleUrl: './header.scss',
})
export class HeaderComponent implements OnInit, OnDestroy {
  @Output() menuToggle = new EventEmitter<void>();

  userCredits: UserCredits | null = null;
  userMenuOpen = false;

  private creditsSub?: Subscription;
  private authSub?: Subscription;

  isAuthenticated = false;

  /**
   * Saldo só aparece se a busca for cobrada. Hoje não é (§3.4 do plano), e mostrar
   * "100 créditos" fazia a tela prometer um teto que o backend não aplica mais.
   */
  readonly creditsEnabled = environment.creditsEnabled;

  constructor(private userService: UserService, private i18n: I18nService, private auth: AuthService) {}

  ngOnInit(): void {
    this.creditsSub = this.userService.credits$.subscribe(c => {
      this.userCredits = c;
    });

    this.authSub = this.auth.isAuthenticated$.subscribe(autenticado => {
      this.isAuthenticated = autenticado;

      // Visitante sem sessão não tem saldo nem perfil: buscar isso só renderia um
      // 401 por carregamento de página, em toda página do site.
      // Segue buscando mesmo com a cobrança desligada: é essa chamada que traz o
      // username, de onde sai a inicial do avatar.
      if (autenticado) {
        this.userService.getCurrentUser().subscribe({ error: () => {} });
      } else {
        this.userCredits = null;
      }
    });
  }

  ngOnDestroy(): void {
    this.creditsSub?.unsubscribe();
    this.authSub?.unsubscribe();
  }

  toggleUserMenu(event: MouseEvent): void {
    event.stopPropagation();
    this.userMenuOpen = !this.userMenuOpen;
  }

  closeUserMenu(): void {
    this.userMenuOpen = false;
  }

  onMobileMenu(): void {
    this.menuToggle.emit();
  }

  /** Idioma que o botão oferece (o oposto do atual). */
  get otherLang(): string {
    return this.i18n.lang === 'en' ? 'PT' : 'EN';
  }

  toggleLang(): void {
    this.i18n.toggle();
  }

  get userInitial(): string {
    return this.userCredits?.username?.[0]?.toUpperCase() ?? '?';
  }

  /**
   * Saldo em forma curta (12,3 mil / 1,2 mi).
   *
   * O número cru cabia no desenho até o token demo entrar com sete dígitos: o selo
   * passou de 50px para 133px e arrastou o header inteiro para além da tela do
   * celular. Saldo é informação de relance — o dígito exato mora na tela de créditos.
   */
  get creditsLabel(): string {
    const value = this.userCredits?.availableCredits ?? 0;
    if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace('.', ',')} mi`;
    if (value >= 10_000) return `${Math.round(value / 1000)} mil`;
    return value.toLocaleString('pt-BR');
  }
}
