import { Component, EventEmitter, Input, OnDestroy, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink, NavigationEnd } from '@angular/router';
import { filter, Subscription } from 'rxjs';
import { TranslatePipe } from '../../i18n/translate-pipe';

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [TranslatePipe, CommonModule, RouterLink],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.scss',
})
export class SidebarComponent implements OnDestroy {
  @Input() collapsed = false;
  @Output() toggle = new EventEmitter<void>();
  @Output() navigate = new EventEmitter<void>();

  currentRoute = '';
  private routerSub?: Subscription;

  constructor(private router: Router) {
    this.currentRoute = router.url;
    // Mantém highlight do item ativo sincronizado com a navegação
    this.routerSub = router.events
      .pipe(filter(e => e instanceof NavigationEnd))
      .subscribe((e: NavigationEnd) => {
        this.currentRoute = e.urlAfterRedirects;
      });
  }

  ngOnDestroy(): void {
    this.routerSub?.unsubscribe();
  }

  isActive(route: string): boolean {
    return this.currentRoute === route || this.currentRoute.startsWith(route + '/');
  }

  onToggle(): void {
    this.toggle.emit();
  }

  onItemClick(): void {
    // Permite que o layout feche o drawer mobile ao navegar
    this.navigate.emit();
  }
}
