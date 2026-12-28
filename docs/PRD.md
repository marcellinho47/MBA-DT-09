# PRD: Catraca

## 1. Problema e objetivo

A Catraca vende ingressos para eventos pequenos. A primeira tentativa do MVP tinha features que funcionavam sozinhas e quebravam juntas: evento cancelado liberava entrada, estorno virava receita e um show de 100 lugares vendeu 112 ingressos.

O objetivo é um MVP em que as regras R01 a R13 valham **quando as features se encontram**.

## 2. Usuários

| Perfil | Acesso |
|---|---|
| Visitante | Vê a vitrine, sem login |
| Participante | Cria conta, compra e vê os próprios ingressos |
| Organizador | Conta vinda da seed; cria e opera os próprios eventos |
| Parceiro | Sistema externo; usa a API com chave |

## 3. Regras de negócio

- **R01** Evento tem nome, data e hora de início, local, lotação (inteiro, mínimo 1) e preço (reais, maior que zero). O início precisa estar no futuro ao criar e ao editar.
- **R02** Evento nasce rascunho. Só evento publicado e não cancelado aparece na vitrine e na API e aceita compras.
- **R03** A lotação nunca fica menor que as vagas ocupadas. Mudança de preço vale só para compras posteriores.
- **R04** Cada evento tem página de gestão com URL própria: editar, publicar, cancelar, check-in e painel.
- **R05** Ocupadas = pendentes + confirmados. Disponíveis = lotação - ocupadas; em evento cancelado, zero.
- **R06** Cada compra é de um ingresso, nasce pendente, já ocupa vaga e é respondida sem esperar o gateway.
- **R07** Sem vaga, a compra é recusada: `Ingressos esgotados` na vitrine, `sold_out` na API. As ocupadas nunca passam da lotação, nem com compras simultâneas.
- **R08** Aprovado pelo gateway: confirmado. Recusado: recusado, com a vaga liberada.
- **R09** Cada ingresso tem código único. "Meus ingressos" mostra evento, status e código.
- **R10** O check-in exibe a primeira situação verdadeira: `Ingresso inválido para este evento`, `Evento cancelado`, `Ingresso não confirmado`, `Ingresso já utilizado`, `Entrada liberada`.
- **R11** Cancelar evento publicado é irreversível: sai da vitrine e da API, não vende, não é editado nem republicado. Em até 10 s, confirmados viram estornados e pendentes viram cancelados; resposta posterior do gateway não muda nada.
- **R12** O painel mostra Confirmados, Pendentes, Check-ins, Vagas disponíveis, Receita (valor pago pelos confirmados) e Estornados, somando vitrine e API.
- **R13** Cada organizador só vê e opera os próprios eventos, inclusive por URL direta. Participante e visitante não acessam a área de organizador.

### Status do ingresso

| Rótulo | API | Quando |
|---|---|---|
| pendente | `pending` | aguardando o gateway |
| confirmado | `confirmed` | gateway aprovou |
| recusado | `declined` | gateway recusou |
| cancelado | `cancelled` | pendente quando o evento foi cancelado |
| estornado | `refunded` | confirmado quando o evento foi cancelado |

O check-in não é status: é o campo `checkedIn`.

## 4. Features

| ID | Feature | Provê | Consome |
|---|---|---|---|
| F01 | Base, contas e acesso | Servidor, banco, migrações, seed, sessão, papéis (`requireRole`), layout | - |
| F02 | Eventos e vitrine | Modelo de evento e seu estado, vitrine, página de gestão com acesso restrito ao dono (`loadOwnedEvent`), edição e publicação | F01 |
| F03 | Compra, gateway e meus ingressos | Modelo de ingresso (inclui `checked_in_at` e `price_cents`), `purchaseTicket`, contagem de vagas, worker do gateway | F01, F02 |
| F04 | API de parceiros | As três rotas do contrato fixo, com chave | F01, F02, F03 |
| F05 | Check-in | Validação do código e registro de entrada | F02, F03 |
| F06 | Cancelamento e painel | Cancelamento do evento com transição dos ingressos; painel | F02, F03 |

O estado "cancelado" do evento pertence ao modelo da F02, e `checked_in_at` ao da F03. Por isso F05 e F06 não dependem uma da outra e podem andar em paralelo.

## 5. Dependências e waves

```mermaid
graph LR
  F01 --> F02
  F01 --> F03
  F02 --> F03
  F01 --> F04
  F02 --> F04
  F03 --> F04
  F02 --> F05
  F03 --> F05
  F02 --> F06
  F03 --> F06
```

| Wave | Features | Execução |
|---|---|---|
| 1 | F01 | sequencial |
| 2 | F02 | sequencial |
| 3 | F03 | sequencial |
| 4 | F04, F05, F06 | **em paralelo**, uma branch, worktree e PR por feature |

## 6. Critérios de aceite por feature

### F01: Base, contas e acesso
- **F01-AC1** Um comando sobe o produto de um clone limpo, com a seed carregada; repetir a seed não gera erro nem duplicata.
- **F01-AC2** Um comando derruba tudo que a subida iniciou.
- **F01-AC3** Um comando roda os gates, com testes automatizados.
- **F01-AC4** O participante cria conta com nome, e-mail e senha, entra e sai; e-mail repetido e senha errada são rejeitados.
- **F01-AC5** Não há cadastro de organizador; a seed cria dois organizadores e um participante.
- **F01-AC6** Participante e visitante não acessam a área de organizador (R13).

### F02: Eventos e vitrine
- **F02-AC1** Criar ou editar com campo inválido ou início no passado é rejeitado (R01).
- **F02-AC2** O evento nasce rascunho, fora da vitrine; publicado, aparece (R02).
- **F02-AC3** Cada evento tem página de gestão com URL própria (R04).
- **F02-AC4** Evento em estado cancelado não aparece na vitrine e não pode ser editado nem publicado (R02, R11).

### F03: Compra, gateway e meus ingressos
- **F03-AC1** A compra responde sem esperar o gateway, com o ingresso pendente e ocupando vaga (R05, R06).
- **F03-AC2** Cartão sem 16 dígitos é rejeitado e nenhum ingresso é criado.
- **F03-AC3** Os finais 0001 a 0004 e os demais seguem o resultado e o prazo do gateway simulado (R08).
- **F03-AC4** A recusa libera a vaga (R05, R08).
- **F03-AC5** Sem vaga, a vitrine exibe `Ingressos esgotados` (R07).
- **F03-AC6** Trinta compras simultâneas com lotação 5 criam exatamente 5 ingressos, em rodadas repetidas (R07).
- **F03-AC7** "Meus ingressos" mostra evento, status e código único, só dos ingressos do próprio participante (R09).
- **F03-AC8** Pagamento pendente sobrevive ao reinício da aplicação (R08).

### F04: API de parceiros
- **F04-AC1** Sem chave ou com chave inválida, as três rotas respondem 401 `unauthorized`.
- **F04-AC2** A listagem traz só eventos à venda, com os campos do contrato (R02, R05).
- **F04-AC3** A compra responde 202 com `ticketId`, `code` e `status: pending` (R06).
- **F04-AC4** Os erros seguem a ordem 422 `invalid_request`, 404 `event_not_available`, 409 `sold_out` (R07).
- **F04-AC5** A consulta devolve ingresso de qualquer canal; inexistente responde 404 `ticket_not_found`.

### F05: Check-in
- **F05-AC1** Cada situação de R10 exibe a mensagem exata, na ordem da lista (R10).
- **F05-AC2** Dois check-ins simultâneos do mesmo código liberam só uma entrada (R10).

### F06: Cancelamento e painel
- **F06-AC1** Só evento publicado pode ser cancelado, e o cancelamento é irreversível (R11).
- **F06-AC2** Em até 10 s, confirmados viram estornados e pendentes viram cancelados (R11).
- **F06-AC3** O painel mostra os seis números conforme as definições (R12).

## 7. Critérios cross-feature

| ID | Dependência | Critério |
|---|---|---|
| X01 | F01 → F02 | O organizador B não vê evento de A na lista nem pela URL direta; participante e visitante também não (R13). |
| X02 | F01 → F03 | O participante recém-cadastrado compra, e o ingresso aparece só na conta dele (R09). |
| X03 | F02 → F03 | Rascunho e cancelado não aceitam compra pela vitrine (R02). |
| X04 | F02 → F03 | Reduzir a lotação abaixo das ocupadas é rejeitado, inclusive com compra simultânea; aumentar é aceito e libera venda (R03, R05). |
| X05 | F02 → F03 | Mudar o preço não altera o valor das compras anteriores (R03). |
| X06 | F01 → F04 | A chave de parceiro configurada na base autentica as três rotas em ambiente recém-subido. |
| X07 | F02 → F04 | Publicar põe o evento na listagem com preço em centavos; rascunho e cancelado respondem 404 `event_not_available` (R02, R11). |
| X08 | F03 → F04 | Compras da vitrine e da API disputam as mesmas vagas; 30 compras simultâneas pela API com lotação 5 dão 5 respostas 202 e 25 respostas 409 (R07). |
| X09 | F03 → F04 | Ingresso comprado na vitrine é consultado pela API, e o status acompanha o gateway (R08). |
| X10 | F02 → F05 | Código de outro evento é inválido, evento cancelado exibe `Evento cancelado` e só o dono faz check-in (R10, R13). |
| X11 | F03 → F05 | Ingresso confirmado pelo gateway entra; pendente e recusado exibem `Ingresso não confirmado` (R08, R10). |
| X12 | F02 → F06 | Evento cancelado pela gestão sai da vitrine e recusa edição; só o dono cancela (R04, R11, R13). |
| X13 | F03 → F06 | Resposta do gateway após o cancelamento não muda o status, e compra simultânea ao cancelamento não deixa ingresso ativo (R11). |
| X14 | F03 → F06 | A receita soma o preço vigente em cada compra, sem os estornados (R03, R12). |

### Integração da wave 4 (verificada na `main`, após os merges)

| ID | Features | Critério |
|---|---|---|
| X15 | F04, F05, F06 | Ingresso vendido pela API conta no painel, passa no check-in e é estornado no cancelamento (R12). |
| X16 | F05, F06 | O check-in aparece no painel; após o cancelamento, o painel zera Check-ins e o código exibe `Evento cancelado` (R10, R11, R12). |
| X17 | F04, F06 | Evento cancelado sai da listagem da API e a compra responde 404 `event_not_available` (R11). |

## 8. Fora de escopo

- Deploy e ambientes além do local.
- Gateway real, e-mail e notificações.
- App mobile e qualidade visual.
- Cadastro de organizador pelo produto.
- Mais de um ingresso por compra, mapa de assentos, cancelamento ou transferência pelo participante.
- Atualização em tempo real: recarregar a página basta.
- Tratamento de múltiplos fusos: o produto usa `America/Sao_Paulo`.
