# Sherlock — ratodelivraria

Comparador de preços de livros em livrarias online brasileiras, no ar em
**[ratodelivraria.com.br](https://ratodelivraria.com.br)**. A busca consulta as lojas
ao vivo (69 ativas: 68 livrarias da plataforma Cedet + Amazon) e mostra onde cada livro,
ou o carrinho inteiro, sai mais barato.

O site é **aberto**: buscar e otimizar carrinho não exigem conta nem custam nada. O login
(e-mail/senha ou Google) é opcional e serve para observar livros e guardar o histórico.

## Funcionalidades

- **Busca por ISBN ou pelo nome** — autocomplete alimentado por um catálogo local
  ([docs/CATALOG-CRAWLER.md](docs/CATALOG-CRAWLER.md)).
- **Resultados por loja** — preço, frete e as três melhores ofertas em destaque.
- **Carrinho** — vários livros de uma vez: melhor loja única e tabela comparativa
  de todas as lojas.
- **Observar preço** (com login) — lista de livros vigiados, com menor preço dos últimos
  30 dias ([docs/PLANO-OBSERVADOS.md](docs/PLANO-OBSERVADOS.md)).
- **Histórico** (com login) — buscas anteriores, com capa e botão para refazer.
- **Mais buscados** — ranking público.
- **Doação via Pix** ("pague um café").
- Interface em português e inglês.

## Stack

| Camada | Tecnologia |
|---|---|
| Backend | .NET 8 (ASP.NET Core Web API), EF Core, Polly, Playwright (Amazon) |
| Frontend | Angular 20 (standalone components), servido por nginx |
| Banco | PostgreSQL 16 (snake_case) |
| Cache | Redis 7 (com senha; cai para memória se indisponível) |
| E-mail | SMTP (Brevo em produção, Mailpit em desenvolvimento) |
| Infra | Docker Compose + Cloudflare Tunnel |

## Início rápido (Docker)

Pré-requisitos: Docker 20.10+ e Docker Compose 2+.

```bash
git clone git@github.com:eh-lucas/ratodelivraria.git
cd ratodelivraria

cp .env.example .env      # preencha os segredos (veja "Configuração")
docker compose up -d --build
docker compose logs -f api
```

Na primeira subida o Postgres roda `scripts/db-init/` (cria o usuário `sherlock_app`
da aplicação) e a API aplica as migrations sozinha. Depois de ~1–2 minutos:

| Serviço | URL |
|---|---|
| Aplicação | http://localhost:4200 |
| Swagger | http://localhost:5177/swagger (só em Development) |
| Health check | http://localhost:5177/health |

Todas as portas são publicadas **só em `127.0.0.1`** — a única entrada externa é o túnel
da Cloudflare.

```bash
docker compose down              # para tudo (mantém os volumes)
docker compose up -d --build api client   # reconstrói só a aplicação
```

> **Não use `docker compose down -v` em produção:** apaga o volume do banco.
> O projeto tem `name: sherlock` fixo no compose para que renomear a pasta não crie
> volumes novos e vazios.

### Serviços

| Serviço | Container | Porta (loopback) | Descrição |
|---|---|---|---|
| `client` | sherlock-client | 4200 | Angular + nginx; faz proxy de `/api` para a API |
| `api` | sherlock-api | 5177 → 8080 | Backend .NET |
| `postgres` | sherlock-postgres | 5433 → 5432 | Banco |
| `redis` | sherlock-redis | 6379 | Cache (256 MB, LRU) |

```
Navegador ──HTTPS──► Cloudflare ──túnel──► cloudflared ──► client :4200 (nginx)
                                                             ├── /     Angular
                                                             └── /api ─► api :8080 ─► postgres / redis
```

## Desenvolvimento local

```bash
# Postgres (5433), Redis (6379) e Mailpit (SMTP 1025, web http://localhost:8025)
docker compose -f docker-compose.dev.yml up -d

# Backend com hot reload — http://localhost:5177
dotnet watch --project Sherlock.Api/Sherlock.Api.csproj

# Frontend com hot reload — http://localhost:4200
cd Client && npm install && npm start
```

Sem `dotnet` instalado, o backend pode ser compilado e testado num container SDK
(veja "Testes").

### Migrations

```bash
dotnet ef migrations add NomeDaMigration --project Sherlock.Data/Sherlock.Data.csproj --startup-project Sherlock.Api/Sherlock.Api.csproj
dotnet ef database update --project Sherlock.Data/Sherlock.Data.csproj --startup-project Sherlock.Api/Sherlock.Api.csproj
```

## Testes

```bash
# Frontend (Karma + Jasmine)
cd Client && npx ng test --watch=false --browsers=ChromeHeadless

# Backend (xUnit, FluentAssertions, Moq; integração com Testcontainers — precisa do Docker)
dotnet test Sherlock.Tests/Sherlock.Tests.csproj
```

Sem SDK .NET no host, rode o backend numa cópia limpa dentro do container:

```bash
docker run --rm -v "$PWD":/src:ro -v /var/run/docker.sock:/var/run/docker.sock \
  -e DOTNET_CLI_HOME=/tmp -e NUGET_PACKAGES=/tmp/nuget -e TESTCONTAINERS_RYUK_DISABLED=true \
  --network host mcr.microsoft.com/dotnet/sdk:8.0 \
  bash -c 'mkdir -p /work && cp -r /src/. /work/ && cd /work &&
           find . \( -name obj -o -name bin \) -type d -prune -exec rm -rf {} + ;
           dotnet test Sherlock.Tests/Sherlock.Tests.csproj --nologo'
```

## Estrutura

```
├── Sherlock.Api/             # Controllers, autenticação (JWT + Google), DI, Program.cs
├── Sherlock.Business/
│   ├── Core/Base/            # W16Engine: busca paralela nas lojas + métricas
│   ├── Core/Scrapers/        # Cedet (JSON infiniteScroll / HTML) e Amazon (Playwright)
│   ├── Core/Crawling/        # CatalogCrawler: catálogo local para o autocomplete
│   ├── Core/Watch/           # Workers do vigia de preço e do e-mail diário
│   ├── Core/Prefetch/        # Pré-busca dos livros populares (desligada)
│   └── Services/             # Carrinho, catálogo, histórico, créditos...
├── Sherlock.Data/            # DbContext, repositórios, migrations
├── Sherlock.Domain/          # Entidades e interfaces (lista de lojas em Provider.cs)
├── Sherlock.Infrastructure/  # Cache e resiliência
├── Sherlock.Tests/           # Unitários e integração
├── Client/                   # Angular 20 (Dockerfile.prod + nginx.conf)
├── scripts/                  # db-init, backup do banco
├── tools/                    # Utilitários de medição (volatilidade de preço, auditoria mobile)
└── docs/                     # Arquitetura, deploy, planos e medições
```

## API

Swagger em `/swagger` (Development). Resumo:

| Rota | Acesso | Descrição |
|---|---|---|
| `GET/POST /api/BookSearch`, `POST /api/BookSearch/single` | público | Preço de um livro em todas as lojas |
| `POST /api/Cart/optimize`, `/optimize-async`, `GET /api/Cart/progress/{jobId}` | público | Otimização de carrinho (síncrona ou com progresso) |
| `POST /api/Cart/best-provider`, `GET /api/Cart/strategies` | público | Melhor loja única; estratégias disponíveis |
| `GET /api/Catalog/suggest`, `/lookup`, `POST /api/Catalog/{id}/resolve-isbn` | público | Autocomplete por nome e resolução de ISBN |
| `GET /api/Providers`, `/active` | público | Lojas cadastradas |
| `GET /api/Ranking/most-searched` | público | Mais buscados |
| `POST /api/auth/register`, `/login`, `/google`, `/refresh`, `/logout` | público | Conta e sessão (JWT + refresh token) |
| `GET/POST/PATCH/DELETE /api/Watched` | login | Livros observados |
| `GET /api/Transactions` | login | Histórico de buscas |
| `GET /api/User/me` | login | Dados do usuário |
| `/api/Credits/*`, `/api/User/credits*` | login | Créditos (sistema desligado — veja abaixo) |

Em produção a Cloudflare limita `/api/` a 20 requisições/min por IP.

## Configuração

Segredos vão no `.env` (modelo comentado em [`.env.example`](.env.example)):

| Variável | Uso |
|---|---|
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | Superusuário do Postgres (administração) |
| `APP_DB_USER`, `APP_DB_PASSWORD` | Usuário de privilégios limitados usado pela API |
| `JWT_SECRET` | Assinatura dos tokens |
| `REDIS_PASSWORD` | Senha do Redis (obrigatória) |
| `GOOGLE_CLIENT_ID` | "Entrar com Google"; vazio esconde o botão |
| `EMAIL_*` | SMTP; com `EMAIL_ENABLED=false` as mensagens só vão para o log |
| `WATCH_SWEEP_ENABLED`, `WATCH_NOTIFY_ENABLED` | Varredura noturna e e-mail diário do vigia (desligados por padrão) |

Chaves relevantes do `Sherlock.Api/appsettings.json`:

| Chave | Padrão | Efeito |
|---|---|---|
| `Search:MaxDegreeOfParallelism` | 20 | Lojas consultadas ao mesmo tempo |
| `QueryCache:DefaultCacheTimeMinutes` | 60 | Validade do cache por livro + loja |
| `Amazon:Enabled` | true | Busca na Amazon via navegador headless |
| `Credits:Enabled` | false | Cobrança por busca; precisa casar com `creditsEnabled` em `Client/src/environments/` |
| `Watch:SweepOnAddEnabled` | true | Busca o preço assim que um livro passa a ser observado |
| `Prefetch:Enabled` | false | Pré-busca periódica dos mais buscados |

O cache vale por **livro + loja**, nunca pela busca inteira: cada transação é executada,
mas as consultas individuais podem vir do cache.

## Produção

O site roda num notebook com Docker, exposto pelo Cloudflare Tunnel (sem portas abertas
no roteador). A produção é construída a partir da `main`:

```bash
git pull --ff-only
docker compose up -d --build api client
```

Detalhes em [docs/DEPLOY.md](docs/DEPLOY.md), [docs/DOMINIO-REGISTRO-BR.md](docs/DOMINIO-REGISTRO-BR.md)
e [docs/EMAIL-DNS.md](docs/EMAIL-DNS.md). O backup diário do banco usa `scripts/backup-db.sh`.

## Documentação

| Documento | Assunto |
|---|---|
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | Visão geral da arquitetura |
| [PLATAFORMA-CEDET.md](docs/PLATAFORMA-CEDET.md) | Servidor, endpoint e dados das livrarias Cedet (medidos) |
| [DESEMPENHO-BUSCA.md](docs/DESEMPENHO-BUSCA.md) | Medições de tempo de busca |
| [CATALOG-CRAWLER.md](docs/CATALOG-CRAWLER.md) | Catálogo local e autocomplete |
| [PROVIDER-AMAZON.md](docs/PROVIDER-AMAZON.md) | Amazon via navegador |
| [PLANO-PRECO-FRESCO.md](docs/PLANO-PRECO-FRESCO.md) | Preço fresco e busca rápida |
| [PLANO-OBSERVADOS.md](docs/PLANO-OBSERVADOS.md) | Login e vigia de preço |
| [PLANO-FRONTEND.md](docs/PLANO-FRONTEND.md) | Correções e remodelamento do frontend |

## Licença

Projeto privado, de uso restrito.
