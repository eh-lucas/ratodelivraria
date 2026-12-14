# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Sherlock is a full-stack web application for scraping and comparing book prices across online retailers, live at https://ratodelivraria.com.br. It uses Clean Architecture with ASP.NET Core 8.0 backend, Angular 20 frontend, and PostgreSQL database.

O site é **aberto**: busca e carrinho são públicos e gratuitos (`Credits:Enabled=false`). Login (e-mail/senha ou Google) é opcional e só libera observados (vigia de preço) e histórico. Produção roda neste notebook via Cloudflare Tunnel e é construída da `main` (ver `docs/DEPLOY.md`).

## Common Commands

### Backend (.NET)

```bash
# Build solution
dotnet build

# Run API (available at http://localhost:5177)
dotnet run --project Sherlock.Api/Sherlock.Api.csproj

# Run with hot reload
dotnet watch --project Sherlock.Api/Sherlock.Api.csproj

# Database migrations
dotnet ef database update --project Sherlock.Data/Sherlock.Data.csproj --startup-project Sherlock.Api/Sherlock.Api.csproj

# Add new migration
dotnet ef migrations add MigrationName --project Sherlock.Data/Sherlock.Data.csproj --startup-project Sherlock.Api/Sherlock.Api.csproj
```

### Frontend (Angular)

```bash
cd Client

# Install dependencies
npm install

# Development server (http://localhost:4200)
npm start

# Production build
npm run build

# Run tests
npm test
```

### Tests (.NET)

```bash
# Run all tests
dotnet test Sherlock.Tests/Sherlock.Tests.csproj

# Run with verbose output
dotnet test Sherlock.Tests/Sherlock.Tests.csproj --verbosity normal

# Run specific test class
dotnet test --filter "FullyQualifiedName~AuthControllerTests"
```

Test project: `Sherlock.Tests/` using xUnit, FluentAssertions, Moq. Os testes `Sherlock.Tests.Integration.*` usam Testcontainers e precisam do Docker.

Sem SDK .NET no host, rode numa cópia limpa dentro do container (montar o repo para escrita falha por `obj/` de root):

```bash
docker run --rm -v "$PWD":/src:ro -v /var/run/docker.sock:/var/run/docker.sock \
  -e DOTNET_CLI_HOME=/tmp -e NUGET_PACKAGES=/tmp/nuget -e TESTCONTAINERS_RYUK_DISABLED=true \
  --network host mcr.microsoft.com/dotnet/sdk:8.0 \
  bash -c 'mkdir -p /work && cp -r /src/. /work/ && cd /work &&
           find . \( -name obj -o -name bin \) -type d -prune -exec rm -rf {} + ;
           dotnet test Sherlock.Tests/Sherlock.Tests.csproj --nologo'
```

Frontend: `cd Client && npx ng test --watch=false --browsers=ChromeHeadless`

### Docker

```bash
# Start all containers (PostgreSQL, Redis, API, Client) — needs .env (see .env.example)
docker-compose up -d

# Deploy em produção (a partir da main)
docker compose up -d --build api client

# Dev: só Postgres, Redis e Mailpit (SMTP 1025, web 8025)
docker compose -f docker-compose.dev.yml up -d

# Rebuild and start specific container
docker-compose build client && docker-compose up -d

# View logs
docker-compose logs -f api
docker-compose logs --tail=50 client

# Stop all containers (NUNCA use -v em produção: apaga o volume do banco)
docker-compose down

# Execute SQL in PostgreSQL container (usuário e banco vêm do .env)
docker exec sherlock-postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT * FROM users;"'
```

**Container names:** `sherlock-postgres`, `sherlock-redis`, `sherlock-api`, `sherlock-client`

As portas são publicadas só em `127.0.0.1`; a entrada externa é o túnel da Cloudflare apontando para `localhost:4200` (o nginx do client faz proxy de `/api`).

**URLs when running with Docker:**
- Frontend: http://localhost:4200
- API: http://localhost:5177
- Swagger: http://localhost:5177/swagger

## Architecture

The solution follows Clean Architecture with these layers:

- **Sherlock.Domain/** - Entities (User, Book, BookPrice, Provider, Query, Transaction, CatalogItem, WatchedBook, PopularBook, Credit*, Token) and repository interfaces
- **Sherlock.Business/** - Business logic, services, scrapers (W16Engine), DTOs, CatalogCrawler (`Core/Crawling`), workers do vigia (`Core/Watch`), prefetch (`Core/Prefetch`)
- **Sherlock.Data/** - EF Core DbContext (SherlockDbContext), repositories, migrations
- **Sherlock.Infrastructure/** - Cross-cutting concerns (cache, resilience)
- **Sherlock.Api/** - ASP.NET Core Web API controllers, JWT authentication (TokenService), DI configuration
- **Client/** - Angular 20 app with standalone components pattern

### Key Patterns

- Repository pattern for data access (IUserRepository → UserRepository)
- DI registration via extension methods on IServiceCollection in each layer
- JWT Bearer authentication (access + refresh token, login Google via ID token) configured in `Sherlock.Api/Configurations/Configurator.cs`
- Angular auth service manages tokens in localStorage with @auth0/angular-jwt
- Snake_case naming convention for database tables and columns (EF Core UseSnakeCaseNamingConvention)
- **DbContextFactory** for concurrent database operations (required for parallel searches)

### DbContextFactory Pattern

Para operações paralelas de banco de dados (ex: buscar preços em múltiplos providers simultaneamente), usamos `IDbContextFactory<SherlockDbContext>` ao invés do DbContext injetado diretamente.

**Por quê?** O DbContext não é thread-safe. Quando `Task.WhenAll` executa múltiplas queries em paralelo, cada task precisa de sua própria instância do DbContext.

**Configuração em `ServiceCollectionExtensions.cs`:**
```csharp
services.AddDbContextFactory<SherlockDbContext>(options =>
    options.UseNpgsql(connectionString).UseSnakeCaseNamingConvention());
```

**Uso nos repositórios:**
```csharp
public class QueryRepository : BaseRepository<Query>, IQueryRepository
{
    private readonly IDbContextFactory<SherlockDbContext> _contextFactory;

    public async Task<Query?> GetCachedQueryAsync(string isbn, int providerId, int cacheTimeMinutes)
    {
        await using var context = await _contextFactory.CreateDbContextAsync();
        return await context.Set<Query>()...
    }
}
```

**Repositórios que usam DbContextFactory:** `QueryRepository`, `TransactionRepository`, `CatalogRepository`

### Database

PostgreSQL connection configured in `Sherlock.Api/appsettings.json`. DbContext: `Sherlock.Data/Context/SherlockDbContext.cs`

**Auto-Migration:** O `Program.cs` aplica migrations automaticamente no startup:
```csharp
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<SherlockDbContext>();
    db.Database.Migrate();
}
```

#### Key Tables

- **transactions** - Aggregates search transactions (user, cost, timing, result type)
- **queries** - Individual provider queries (provider_id, price, title, response time)
- **providers** - Book retailers (94 cadastrados, 69 ativos: 68 Cedet + Amazon)
- **catalog_items** - Catálogo local das lojas Cedet, alimenta o autocomplete por nome
- **watched_books** - Livros observados por usuário (vigia de preço)
- **books** - Book catalog
- **book_prices** - Historical price data
- **users** - User accounts (com available_credits, total_credits_used)
- **credit_packages** / **credit_transactions** - Sistema de créditos (desligado: `Credits:Enabled=false`)

#### Transaction/Query Model

Each search creates one `Transaction` with multiple `Query` records:
- `Transaction`: Who searched, total cost, execution time, best result reference
- `Query`: Individual provider result (provider_id, transaction_id, price, title, success/error)

#### Persistência Automática

O `W16Engine` persiste automaticamente cada transação via `TransactionPersistenceService`:
1. Cria `Transaction` com `InputParameters` (JSON com título, ISBN, autor)
2. Salva todas as `Query` entities em batch
3. Identifica a melhor query (menor preço) e atualiza `BestQueryId`
4. Serializa erros em `Transaction.Errors` (JSON)

**Fluxo:**
```
Controller (público; userId se logado) → Service → W16Engine.ExecuteTransaction(requestor, userId)
                                         ↓
                               TransactionPersistenceService.PersistAsync()
```

**Importante:** `userId` é opcional (`int?`) — visitantes sem conta buscam normalmente e a transação é gravada com `userId` nulo.

### Web Scraping

Core engine in `Sherlock.Business/Core/Base/W16Engine.cs`:
- Configurable parallelism via `Search:MaxDegreeOfParallelism` (20 em produção — medido; são ~68 domínios em 2 IPs, não aumente sem medir)
- Detailed metrics logging (response times, P50/P95, throughput)
- Uses `ScraperFactory` to create scrapers by provider category
- **Persistência automática**: Após cada busca, persiste Transaction e Queries no banco via `ITransactionPersistenceService`

Scrapers in `Sherlock.Business/Core/Scrapers/`:
- **Cedet/HttpClient/CedetSingleSearchHttpClient** - Lojas Cedet (OpenCart)
  - Caminho preferido: endpoint JSON `index.php?route=product/search/infiniteScroll` (parse em `Cedet/Json/CedetJsonSearchParser`) — preço, autor e disponibilidade sem parsear HTML
  - Fallback: HTML via HtmlAgilityPack com múltiplos seletores, usando o `SearchUrlTemplate`
  - Polly retry policy; formato de preço brasileiro (R$ 1.234,56)
- **Amazon/AmazonBrowserScraper** - Amazon via navegador headless (Playwright), `Amazon:Enabled`, concorrência limitada (`MaxConcurrentPages`). Ver `docs/PROVIDER-AMAZON.md`

**Scraper Selection:** O `ScraperFactory` escolhe pelo `ProviderCategoryEnum` (`Cedet` → `CedetSingleSearchHttpClient`, `Amazon` → `AmazonBrowserScraper`). Para outro tipo de site, crie o scraper e associe a categoria no factory.

**Carga nas livrarias:** as lojas Cedet dividem poucos IPs; detalhes medidos em `docs/PLATAFORMA-CEDET.md` e `docs/DESEMPENHO-BUSCA.md`.

**URL Templates:** Cada provider tem um `SearchUrlTemplate` que define o formato da URL de busca:
- Default (OpenCart): `index.php?route=product/search&search={search}` - usado por 93/94 providers
- WooCommerce: `?s={search}&post_type=product` - para lojas WordPress/WooCommerce
- O placeholder `{search}` é substituído pelo termo de busca URL-encoded

### Caching & Resilience

- Redis cache (com senha, 256 MB LRU; falls back to in-memory). Validade da query: `QueryCache:DefaultCacheTimeMinutes` (60)
- Polly for retry policies and circuit breaker
- `ResilientScraperWrapper` for scraper resilience

**IMPORTANTE - Regra de Cache:**
- **Transactions NÃO são cacheadas** - cada transação é única e deve ser executada
- **Queries SÃO cacheadas** - resultados individuais de busca em um provider específico
- Exemplos:
  - Transação "consultar 1 livro em 3 providers" = 3 queries (cada query pode ser cacheada)
  - Transação "consultar 3 livros em 3 providers para melhor provider" = 9 queries (cada query pode ser cacheada)
- O cache é por combinação livro+provider, não por transação completa

## API Endpoints

- Swagger UI: `http://localhost:5177/swagger` (development only)

### Autenticação (públicos)
- `POST /api/auth/register` - User registration
- `POST /api/auth/login` - User login
- `POST /api/auth/google` / `GET /api/auth/google/config` - Login com Google (ID token)
- `POST /api/auth/refresh`, `POST /api/auth/logout`, `GET /api/auth/validate`

### Busca de Livros (públicos)
- `GET /api/BookSearch?title={title}&isbn={isbn}` - Search book prices (título OU ISBN obrigatório)
- `POST /api/BookSearch` - Search with body (title, isbn, author, providerUrls)
- `POST /api/BookSearch/single` - Busca livro único, retorna melhor opção + 2 alternativas

### Carrinho (públicos)
- `POST /api/Cart/optimize` - Optimize cart for best prices (múltiplos providers)
- `POST /api/Cart/optimize-async` + `GET /api/Cart/progress/{jobId}` - Mesma otimização com progresso
- `POST /api/Cart/best-provider` - Encontra melhor provider único para todos os livros
- `GET /api/Cart/search?title={title}` - Busca preço de um livro
- `GET /api/Cart/strategies` - Estratégias disponíveis

#### Cart Optimization Flow

O endpoint `/api/Cart/optimize` recebe uma lista de livros (ISBN + quantidade) e retorna:

1. **providerComparisons**: Tabela comparativa de TODOS os providers, ordenada por:
   - Providers com todos os livros primeiro (ordenados por menor preço total)
   - Providers parciais depois (ordenados por menor preço total)

2. **providerCarts**: Melhor opção de compra (provider com menor preço total que tem todos os livros)

3. **Métricas**: totalCost, booksCost, savings, savingsPercent, executionTimeMs, creditsUsed

**Exemplo de request:**
```json
{
  "books": [
    {"isbn": "9788535914849", "quantity": 1},
    {"isbn": "9788532530790", "quantity": 1}
  ],
  "strategy": 0,
  "maxProviders": 0,
  "includeShipping": true
}
```

**Lógica em `CartOptimizer.cs`:**
- Agrupa preços por provider
- Calcula total por provider para TODOS os livros
- Identifica quais providers têm todos os livros vs parciais
- Ordena e retorna comparação completa

### Providers (públicos)
- `GET /api/Providers` - List all providers
- `GET /api/Providers/active` - List active providers only

### Catálogo e ranking (públicos)
- `GET /api/Catalog/suggest` - Autocomplete por nome (ver `docs/CATALOG-CRAWLER.md`)
- `GET /api/Catalog/lookup`, `POST /api/Catalog/{id}/resolve-isbn`
- `GET /api/Ranking/most-searched` - Mais buscados

### Conta (requerem autenticação)
- `GET/POST/PATCH/DELETE /api/Watched`, `GET /api/Watched/history` - Livros observados (ver `docs/PLANO-OBSERVADOS.md`)
- `GET /api/Transactions`, `GET /api/Transactions/{id}` - Histórico de buscas
- `GET /api/User/me`, `/api/User/credits`, `/api/User/credits/history`
- `/api/Credits/*` - Pacotes e compra de créditos (sistema desligado)

### Feature flags (`Sherlock.Api/appsettings.json`)
- `Credits:Enabled` (false) — precisa casar com `creditsEnabled` em `Client/src/environments/`
- `Watch:SweepOnAddEnabled` (true), `Watch:SweepEnabled` / `Watch:NotifyEnabled` (false; env `WATCH_*`) — varredura noturna e e-mail mandam tráfego para fora, ligar é decisão de implantação
- `Email:Enabled` (false; env `EMAIL_*`) — desligado, mensagens vão só para o log
- `Amazon:Enabled` (true), `Prefetch:Enabled` (false), `CartRequery:Enabled` (true)

## Key Entry Points

- Backend: `Sherlock.Api/Program.cs`
- Frontend: `Client/src/app/app.ts` with routes in `app.routes.ts`
- Auth flow: `Sherlock.Api/Controllers/AuthController.cs` ↔ `Client/src/app/services/auth-service.ts`
- Search flow: `BookSearchController` → `W16Engine.ExecuteTransaction()` → `Scrapers`
- Cart optimization: `CartController` → `CartOptimizationService` → `CartOptimizer`

### Frontend Pages

Em `Client/src/app/pages/` (rotas em `app.routes.ts`):

- **HomePage** (`/home`) - Hero com busca direta e atalhos
- **SearchPage** (`/search`) - Busca por ISBN ou nome (autocomplete) e carrinho para otimização
- **ResultsPage** (`/resultado`) - Resultados por loja, top 3, botão "Observar preço", tabela comparativa
- **WatchedPage** (`/watched`) e **HistoryPage** (`/history`) - Observados e histórico (pedem login)
- **ProfilePage** (`/profile`) e **CreditsPage** (`/credits`) - Protegidas por `authGuard`
- **LoginPage**, **RegisterPage**, páginas legais (`/privacidade`, `/termos`)

Outros: i18n PT/EN em `Client/src/app/i18n/`, doação Pix em `Client/src/app/pix/`, tokens de design em `Client/src/styles/_tokens.scss`, preços via `utils/format-price.ts`.

## Providers

Book retailers configured in `Sherlock.Domain/Entities/Provider.cs` (84 Cedet + 1 Amazon no código; no banco: 94 cadastrados, 69 ativos — `IsActive` é a fonte da verdade):
- Each has: Id, Name, Url, ProviderCategoryEnum, MinFreeShipping, BaseShippingCost, IsActive, SearchUrlTemplate
- Categories: Cedet (OpenCart stores), Amazon
- Use `Provider.AllSources` to access the static list
- SearchUrlTemplate permite configurar o formato da URL de busca por provider (default: OpenCart)
