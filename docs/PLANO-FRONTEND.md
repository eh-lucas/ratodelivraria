# Plano de Ação — Front-end (`Client/`)

Diagnóstico e plano de correção das inconsistências, bugs e melhorias do front-end do **ratodelivraria** (Angular 20).

---

## Fase 1 — Bugs críticos e consistência de estado

- [x] **Auth / Interceptor (`auth-interceptor.ts`, `auth-service.ts`, `header.ts`, `user-menu.ts`)**
  - Notificar falha de `refresh()` para requisições concorrentes aguardando renovação (evitar loading infinito / promessa pendurada).
  - Expor estado reativo `isAuthenticated$` em `AuthService` para que `HeaderComponent` reflita login/logout/expiração sem depender de recarregamento.
  - Remover navegação duplicada para `/login` em `UserMenuComponent.logout()` (já feita em `AuthService.logout()`).
- [x] **Cadastro (`register-page.ts`)**
  - Corrigir `passwordMatchValidator` para limpar o erro `mismatch` em `confirmPassword` quando as senhas voltarem a coincidir (preservando outros erros como `required`).
- [x] **Resultados (`results-page.ts`)**
  - Implementar `OnDestroy` para cancelar o polling (`optimizeCartWithProgress`) e a inscrição em `route.queryParamMap` ao sair da tela ou trocar de busca.
  - Corrigir `rankOffers()` para ranquear entre ofertas comparáveis (`hasAllBooks` quando houver), evitando que carrinhos parciais distorçam `priceRank` e `overBest`.
  - Corrigir `pinAmazon()` para só fixar no topo quando a ordenação for por menor preço (`sortKey === 'price'`).
- [x] **Busca (`search-page.ts`, `search-page.html`)**
  - Implementar `OnDestroy` para desinscrever `nameQuery$`.
  - Fechar o dropdown de sugestões ao clicar fora do formulário e ao pressionar `Esc`.
- [x] **Observados (`watched-page.ts`)**
  - Aceitar ISBN-10 com dígito verificador `X` (alinhando com `search-page.ts`).
  - Tratar erros nas ações `remove()` e `togglePause()` exibindo feedback ao usuário.
- [x] **Home (`home-page.html`)**
  - Evitar exibir `"mais de 0 livrarias"` enquanto os providers carregam ou em falha de rede (usar fallback `"dezenas de livrarias"`).

---

## Fase 2 — Coerência de produto, i18n, acessibilidade e limpeza

- [x] **Seletor de idioma e Google locale (`header.ts`, `header.html`, `header.scss`, `google-identity.ts`)**
  - Trocar o botão que mostrava o idioma oposto (`EN` quando em PT) por um seletor claro `PT | EN` destacando o idioma atual ativo.
  - Passar o idioma atual (`pt-BR` ou `en`) para o `locale` do botão do Google em `GoogleIdentityService`.
- [x] **Completar i18n e acentuação (`translations.ts` + templates)**
  - Traduzir strings faltantes (`Pesquisar` em `search-page.html`, `suggestionError`, `Remover`, `Expandir/Recolher menu` na sidebar, `livros`/ordinal/`falha` em `results-page`, `Carrinho`/`Unitária`/`Outro`/`cr` em `history-page`, `ruleLabel` em `watched-service` e `confirm` em `watched-page`, e textos de `profile-page`/`credits-page`).
  - Corrigir português sem acento em `profile-page.html`, `credits-page.html`, `credits-page.ts` e chaves correspondentes em `translations.ts`.
- [x] **Alinhar `creditsEnabled` em todo o app**
  - Esconder custo estimado em créditos na `search-page`, linhas/botão de créditos na `results-page`, coluna/linha de custo na `history-page`, card/histórico de créditos na `profile-page` e item "Comprar créditos" no `user-menu` quando `environment.creditsEnabled === false`.
  - Alinhar `environment.ts` / `environment.prod.ts` (remover `demoMode: true` legado que contradiz o login real).
- [x] **Padronizar formatação de moeda BR (`R$ 49,90`)**
  - Criar pipe/helper compartilhado (`BrlPipe` / `formatBrl`) usando `toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })` e aplicar em `results-page`, `watched-page`, `history-page`, `watched-service` e `search-page`.
- [x] **Layout, modais e acessibilidade**
  - Tornar a sidebar `position: sticky; top: 0` no desktop e impedir que o drawer mobile abra colapsado.
  - Remover padding duplicado em `.search` abaixo de 600px (`search-page.scss`).
  - Fechar `coffee-modal` e o modal de detalhes de `history-page` com `Esc`, adicionar `role="dialog" aria-modal="true"` e fallback de cópia no `coffee-modal`.
  - Tornar a marca no topo de `/login` e `/register` clicável para `/home`.
- [x] **Limpeza de código morto**
  - Remover `components/input/` (duplicado), `components/input-component/input-component.html` (vazio), `components/link-button-component/` e `components/login-component/`.

---

## Fase 3 — Remodelamento visual e melhorias de UX (próxima etapa)

- [ ] Expandir `_tokens.scss` com tokens semânticos (`--success`, `--warning`, `--danger-soft`, sombras) e alinhar `profile-page` e `credits-page` ao design system.
- [ ] **Home**: barra de busca direta no Hero e revisão dos cards de atalho.
- [ ] **Busca**: exibir título do livro na lista de itens adicionados e fluxo de 1 clique para busca unitária.
- [ ] **Resultados**: botão "Observar preço" direto nos resultados e destaque visual da melhor oferta.
- [ ] **Observados**: autocomplete por nome do livro, confirmação sem `window.confirm` e layout em cards no mobile.
- [ ] **Histórico**: destacar título do livro na tabela e botão "Buscar de novo" em cada item.
