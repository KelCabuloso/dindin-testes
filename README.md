# DinDin

Controle de entradas, gastos, cartões e sobra do mês. Os dados ficam no navegador e, com login, sincronizam pela nuvem.

O aplicativo continua estático: dá para abrir `index.html` ou publicar a pasta. O build é opcional.

## Rodar

```bash
npm install
npm run dev
```

Outros comandos:

- `npm run check` confere a sintaxe e as regras de recorrência, parcelas e valores
- `npm run build` gera `dist/` para publicação
- `npm run preview` abre o resultado do build

## Pastas

- `index.html` — página, sem CSS nem lógica embutidos
- `src/styles/app.css` — visual, temas e layout
- `src/boot/theme.js` — aplica o tema salvo antes da primeira pintura
- `src/app/main.js` — lançamentos, chat, cartões, lixeira e sincronização
- `sw.js` — só notificações; não guarda cache das telas

`src/app/main.js` é um script clássico de propósito. Lançamentos, preferências e a sessão compartilham o mesmo escopo. Transformar esse arquivo em módulos separados mudaria esse comportamento.

## Publicação

Caminhos relativos (`./src/...` e `./sw.js`). A pasta do repositório já funciona num host estático. Se usar `npm run build`, publique o conteúdo de `dist/`.
