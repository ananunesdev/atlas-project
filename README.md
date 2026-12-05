# Atlas

O **Atlas** é uma aplicação web pessoal de organização do conhecimento, projetada com interface minimalista inspirada no Apple Notes e no macOS para registrar aprendizados, organizar pesquisas, guardar reflexões e conectar ideias entre diferentes áreas.

> **Observação sobre o estado atual:** a seção **Explore** ainda está em desenvolvimento. As Etapas 1 (estrutura visual e navegação) e 2 (cadastro manual, detalhes, coleção e persistência local) já estão implementadas; integrações com fontes externas, IA e conversão direta de referências em notas serão desenvolvidas em etapas futuras.

---

## Principais funcionalidades

- **Home:** visão geral da biblioteca com contagem de notas, categorias e favoritos, notas atualizadas recentemente e entradas recentes.
- **Library:** visualização em grade ou lista, pesquisa por título/conteúdo/tags/fontes, filtros combinados por categoria, tags e favoritos, além de múltiplas opções de ordenação.
- **Criação e edição de notas (`Editor`):** salvamento automático em segundo plano, resumo curto, categoria, tags, texto principal, reflexão pessoal, fontes com links validados e vínculo manual bidirecional entre notas relacionadas.
- **Categories:** criação, renomeação e exclusão de categorias com migração automática das notas associadas.
- **Connections (`List` | `Graph`):**
  - **List:** visualização em lista das relações bidirecionais existentes e sugestões manuais por tags em comum.
  - **Knowledge Graph:** mapa SVG interativo com layout force-directed, tamanho proporcional ao grau de conexões, zoom centrado no cursor (`0.35x`–`3.2x`), pan, arraste manual de nós com persistência automática, busca integrada sem acentuação/caixa e exploração discreta de nós relacionados.
- **Favorites:** acesso rápido às notas marcadas como favoritas.
- **Settings:** personalização do nome de saudação, ordenação padrão, layout padrão da biblioteca, restauração de exemplos e limpeza de notas.
- **Explore *(em desenvolvimento)*:** área editorial independente com navegação interna (*Visão geral*, *Notícias*, *Artigos*, *Podcasts*, *Documentários e vídeos*, *Livros*, *Minha coleção*), cadastro manual com validação de URL, visualização detalhada, filtros combinados por tipo/tema/pesquisa, gestão do *Livro da Semana* com histórico preservado e conteúdos demonstrativos identificados como exemplo.

---

## Tecnologias utilizadas

- **React 19** + **TypeScript**
- **Vite 8** (`@vitejs/plugin-react`)
- **Tailwind CSS v4** (`@tailwindcss/vite`)
- **LocalStorage** para persistência integral no navegador

---

## Estrutura de pastas

```text
.
├── .env.example
├── .gitignore
├── README.md
├── bun.lock
├── index.html
├── metadata.json
├── package.json
├── tsconfig.json
├── vite.config.ts
└── src/
    ├── App.tsx
    ├── index.css
    ├── main.tsx
    ├── storage.ts
    ├── types.ts
    ├── components/
    │   ├── Editor.tsx
    │   ├── Icons.tsx
    │   ├── KnowledgeGraph.tsx
    │   ├── NoteCards.tsx
    │   └── Views.tsx
    ├── explore/
    │   ├── ExploreCard.tsx
    │   ├── ExploreDetailModal.tsx
    │   ├── ExploreFormModal.tsx
    │   ├── ExploreNav.tsx
    │   ├── ExplorePage.tsx
    │   ├── ExploreThemes.tsx
    │   ├── WeeklyBookModal.tsx
    │   ├── WeeklyBookSpotlight.tsx
    │   ├── data.ts
    │   ├── storage.ts
    │   └── types.ts
    └── graph/
        ├── layout.ts
        └── storage.ts
```

---

## Persistência no navegador (`localStorage`)

Cada módulo mantém sua chave independente para preservar integridade e compatibilidade:

- `atlas.v1`: notas, categorias, relações manuais e preferências do usuário.
- `atlas.nav`: última rota visitada para restauração de navegação.
- `atlas.graph.v1`: coordenadas manuais dos nós no Knowledge Graph (associadas por `note.id`).
- `atlas.explore.v1`: referências cadastradas manualmente no Explore, itens salvos em *Minha coleção* e histórico do *Livro da Semana*.

---

## Pré-requisitos

- **Node.js** `>= 18` (recomendado `>= 20`)
- **npm** (incluso no Node.js) ou **Bun**

---

## Como instalar e executar localmente

1. Instale as dependências:

   ```bash
   npm install
   ```

   *(Opcionalmente, utilizando Bun: `bun install`)*

2. *(Opcional)* Caso venha a utilizar variáveis de ambiente futuramente, copie o arquivo de exemplo sem expor credenciais no repositório:

   ```bash
   cp .env.example .env.local
   ```

3. Inicie o servidor de desenvolvimento (porta `3000`):

   ```bash
   npm run dev
   ```

4. Acesse no navegador:

   ```text
   http://localhost:3000
   ```

---

## Verificação e build de produção

- **Verificação de tipos TypeScript:**

  ```bash
  npm run lint
  ```

- **Gerar build de produção (pasta `dist/`):**

  ```bash
  npm run build
  ```

- **Pré-visualizar o build de produção localmente:**

  ```bash
  npm run preview
  ```
