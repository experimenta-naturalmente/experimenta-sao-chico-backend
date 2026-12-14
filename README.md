# Experimenta São Chico - API

Backend em Node.js + Express + TypeScript que serve os dados do app (Postgres) e as imagens (Garage, compatível com S3).

## Requisitos

- Node.js 20+
- Postgres 15+
- Uma service account do Firebase do projeto (Firebase Auth; e o Firestore, para a cópia inicial)
- Storage S3 acessível (Garage/MinIO)

## Configuração

1. Copie `.env.example` para `.env` e preencha as variáveis (`DATABASE_URL` incluso).
2. Credenciais do Firebase: cole o JSON da service account em `FIREBASE_SERVICE_ACCOUNT` (uma linha) ou aponte `GOOGLE_APPLICATION_CREDENTIALS` para um arquivo.
3. Instale as dependências: `npm install`.
4. Popule o banco a partir do Firestore (só na primeira vez): `npm run seed:dev`.

## Rodando

- Desenvolvimento: `npm run dev`
- Build: `npm run build` e depois `npm start`

As tabelas são criadas automaticamente no boot da API e do seed (`src/db/schema.ts`).

## Endpoints

- `GET /health`
- `GET /category`
- `GET /category/:id/tags`
- `GET /tag`
- `GET /spot` e `GET /spot?profileId=:id`
- `GET /spot/:id`
- `POST /spot` (protegido; payload do cadastro do app)
- `GET /event`, `GET /event/:id`, `POST /event` (protegido)
- `GET /route`, `GET /route/:id`
- `GET /users/:id`
- `POST /upload` (multipart, campo `file`, protegido) -> `{ "url": "..." }`
- `GET /image/experiences/:docId/:index`

Usuário logado (sempre exigem `Authorization: Bearer <Firebase ID token>`):

- `GET /me`, `PUT /me` (`name`, `email`, `cpf`, `phone`; campos ausentes não mudam)
- `GET /me/profile-image`, `PUT /me/profile-image` (corpo binário, `Content-Type: image/*`, até 2 MB)
- `GET /me/favorites`, `PUT /me/favorites/:experienceId`, `DELETE /me/favorites/:experienceId`
- `GET /me/location`, `PUT /me/location` (`latitude`, `longitude`)

As demais rotas de escrita exigem token quando `REQUIRE_AUTH=true`.

## Banco de dados

As tabelas espelham as antigas coleções do Firestore: `experience_categories`, `tags` (+ `tag_categories`), `experiences`, `routes`, `users`, além de `password_reset_codes` e `seed_state`. A coluna `id` guarda o ID de documento original do Firestore e `numeric_id` o inteiro estável que o app usa (`numericId` em `src/store.ts`). Campos sem coluna própria ficam em `extra` (JSONB). Spots e eventos são separados pela categoria `Evento` (ver `src/mappers.ts`).

`src/scripts/seedFromFirestore.ts` copia o Firestore para o Postgres uma única vez (registrada em `seed_state`). Com `--force`, apaga o conteúdo do Postgres e copia de novo.

## Docker

`docker build -t experimenta-api .` e rode com as variáveis de ambiente do `.env`. Em produção use o `docker-compose.yml` (Postgres + seed + Garage + API); ver `DEPLOY.md`.
