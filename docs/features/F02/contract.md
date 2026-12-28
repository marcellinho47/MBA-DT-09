# F02: Contrato

## Pré-requisitos

Produto no ar pelo `./scripts/up.sh`, contas da seed. Onde indicado, o estado é preparado por SQL no container `db`, porque a feature dona da ação ainda não existe.

## Itens

| Item | Verificação | Esperado |
|---|---|---|
| C01 | Criar evento válido como A | Criado como rascunho, com URL de gestão própria |
| C02 | Criar com início ontem; depois editar um válido para ontem | Os dois rejeitados com 422; nada gravado |
| C03 | Criar com nome ou local vazio, lotação 0, -1 e 1.5, preço 0, negativo e texto | Todos rejeitados com 422 |
| C04 | Abrir a vitrine deslogado com o rascunho criado | Não aparece; página pública responde 404 |
| C05 | Publicar e abrir a vitrine deslogado | Aparece com nome e preço |
| C06 | Editar todos os campos na gestão | Valores novos na gestão e na vitrine |
| C07 | Marcar o evento como `cancelled` por SQL | Some da vitrine; página pública 404; gestão sem formulário; POST de editar e publicar rejeitados, sem alterar o banco |
| C08 | Como B, abrir a lista e a URL de gestão do evento de A | Lista sem o evento; 404 sem nome nem números |
| C09 | Como B, enviar POST de editar e publicar para o evento de A | 404; banco inalterado |
| C10 | Como participante e deslogado, abrir a URL de gestão | 403 e redirecionamento, sem dados |
| C11 | Preço `100,00` e `0,29` | Gravados como 10000 e 29 centavos |
| C12 | `./scripts/gates.sh` | Código 0 |

## Mapeamento

| Critério do PRD | Itens |
|---|---|
| F02-AC1 | C02, C03, C11 |
| F02-AC2 | C01, C04, C05 |
| F02-AC3 | C01, C06 |
| F02-AC4 | C07 |
| X01 | C08, C09, C10 |
