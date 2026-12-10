# Folder Nodes

[English](../../README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Русский](README.ru.md) · [Tiếng Việt](README.vi.md) · [العربية](README.ar.md)

O Folder Nodes combina uma pasta do Obsidian com uma nota Markdown de mesmo nome. Por exemplo, a pasta A e a nota A/A.md formam um nó completo. Se faltar uma das partes, o plugin mostra "Incompleto" e não cria nem move arquivos por conta própria.

Este guia curto explica as tarefas mais comuns e os cuidados necessários. As instruções completas estão em [inglês](../../README.md) e [chinês simplificado](README.zh-CN.md).

## Instalação

Em “Configurações → Plugins não oficiais → Procurar”, procure Folder Nodes, instale e ative o plugin. Se ele não aparecer, baixe `folder-nodes-<version>.zip` em [Releases](https://github.com/ZHYX91/obsidian-folder-nodes/releases) e extraia a pasta `folder-nodes` em `Vault/.obsidian/plugins/`. O ZIP já contém a pasta do plugin; não o extraia dentro de `plugins/folder-nodes/`.

Você também pode colocar `main.js`, `manifest.json` e `styles.css` da mesma versão diretamente em `Vault/.obsidian/plugins/folder-nodes/`. Recarregue o Obsidian e ative o plugin. Não misture versões. Ao atualizar, preserve `data.json` para manter as preferências e regras de exclusão.

## Como usar

1. Use "Novo nó" para criar pasta e nota juntas. Clique no nome da pasta para abrir a nota do nó. Em "Conteúdo do nó", veja os filhos, imagens, vídeos e outros arquivos.
2. Verifique se a pasta A contém A/A.md. Se faltar alguma parte, crie-a quando desejar ou marque o item como "Não gerenciado".
3. Abra o grafo de nós: "Global" mostra todos os nós gerenciados, "Subárvore" mostra o nó selecionado e seus descendentes, e "Local" mostra a vizinhança. Você pode alternar 2D/3D e exibir links entre notas.

No computador, arraste os cartões em **Conteúdo do nó** para reordenar os nós que têm o mesmo pai. Para mudar o pai, solte o nó sobre a pasta de destino no explorador de arquivos. Para posicioná-lo logo antes ou depois de outro nó, ative a ordenação manual dos filhos no nó pai. No Android, use o menu para mover ou reordenar nós.

No grafo 2D do computador, use **Reorganizar nós** para reordenar os filhos de um nó com ordenação manual. Para mover um nó para outra pasta, ative **Grafo de nós → Permitir arrastar para alterar a hierarquia dos nós** (desativado por padrão), solte-o no centro do novo nó pai e confirme o destino. Em qualquer grafo, selecione um nó que possa ser movido e use **Mover nó** para movê-lo ou reordená-lo manualmente.

Use **Ordenação do álbum** para ordenar o álbum. **Copiar todos os links das imagens** copia os links de todas as imagens nessa ordem, inclusive das páginas seguintes. Em **Geral → Visualização de conteúdo**, escolha entre imagens incorporadas ou links comuns, com ou sem linhas em branco entre eles. Por padrão, cada imagem é copiada como uma incorporação em sua própria linha, sem linhas em branco entre elas. Imagens em subpastas ficam de fora.

Ao criar um nó a partir de texto selecionado, é possível conferir nome, local e aliases. Links internos que ainda não existem também podem criar nós na área gerenciada. Seleções que atravessam várias células de uma tabela Markdown são recusadas para evitar danos à tabela. Por exemplo, ao confirmar o nome `Trip`, o texto selecionado passa a ser o conteúdo de `Trip/Trip.md` no local escolhido. Na nota original, o texto é substituído por um link para a nova nota.

O conteúdo do nó mostra o caminho atual e explica os estados vazio, oculto, não gerenciado ou incompleto. Os botões disponíveis abrem um nó pai válido, as regras de gerenciamento ou a verificação somente leitura, ou mostram nós ocultos durante a sessão. Nos gráficos Canvas, as setas vão ao nó mais próximo naquela direção da tela; Home e End selecionam o primeiro e o último nó visível.

Se a criação falhar depois de criar uma nota, a limpeza remove apenas arquivos que ainda pertencem à operação e não foram alterados. Notas abertas ou editadas são preservadas. O erro informa os caminhos restantes e o motivo: salve e confira esses arquivos antes de decidir se os exclui manualmente.

**Criar nós de pasta ao abrir links sem destino** — Desativado por padrão. Abrir um link sem destino no escopo gerenciado cria uma pasta e uma nota com o mesmo nome. Editar o texto do link não cria arquivos. Se a criação por links estiver ativada no Chrono Notes, ele terá prioridade nos links de notas periódicas correspondentes.

## Capturas de tela

As imagens mostram o conteúdo dos nós, o explorador de arquivos, o grafo de nós e as configurações de ícones, seleção e nomes.

![Painel com nós filhos, mídia e arquivos](https://raw.githubusercontent.com/ZHYX91/obsidian-folder-nodes/main/docs/assets/folder-nodes-contents-en.png)

![Explorador de arquivos do Obsidian e estado dos nós](https://raw.githubusercontent.com/ZHYX91/obsidian-folder-nodes/main/docs/assets/folder-nodes-explorer-en.png)

![Grafo de nós com a hierarquia de pastas](https://raw.githubusercontent.com/ZHYX91/obsidian-folder-nodes/main/docs/assets/folder-nodes-graph-en.png)

![Configurações de ícones e aparência dos nós](https://raw.githubusercontent.com/ZHYX91/obsidian-folder-nodes/main/docs/assets/folder-nodes-settings-icons-en.png)

**Exemplo de configurações de seleção e nomes**

Este exemplo mostra as configurações de nomes e aliases. A página atual também inclui **Confirmar antes de criar**, ativado por padrão. Ao criar a partir de texto selecionado, uma prévia separada mostra o nome, o destino e os aliases do nó. O texto selecionado se torna o conteúdo da nova nota.

![Exemplo de configurações de seleção e nomes](https://raw.githubusercontent.com/ZHYX91/obsidian-folder-nodes/main/docs/assets/folder-nodes-creation-en.png)

## Recursos

Você continua usando o Explorador de Arquivos do Obsidian. O plugin acrescenta a barra lateral de conteúdo dos nós, o grafo de nós, ícones e ordenação manual entre nós irmãos.

Você pode criar, renomear, mover, mesclar, ordenar e excluir nós completos. O Explorador de Arquivos original do Obsidian continua funcionando. O conteúdo de um nó separa filhos, álbum de imagens estáticas e outros arquivos. GIFs usam miniaturas paradas; vídeos e áudios não têm reprodução embutida. O grafo de nós mantém a hierarquia de pastas e pode mostrar links entre notas.

## Requisitos e compatibilidade

É necessário Obsidian 1.12.7 ou mais recente.

O plugin funciona no computador e no Android. No Android, as pastas são movidas pelos menus. A compatibilidade com iOS ainda não foi verificada.

## Configurações

**Geral**: idioma, nós ocultos e página inicial. **Gerenciamento**: regras de exclusão, organização em lote, migração e verificação somente leitura. **Ícones e aparência**: herança, posição e fontes de emoji. **Seleção e nomes**: confirmação, aliases e regras de nome. **Grafo de nós**: dimensão, direção e desempenho. Trocar o idioma não modifica as notas.

Por padrão, o plugin não gerencia `AGENTS.md` e `CLAUDE.md` na raiz do cofre, nem arquivos Markdown ou pastas com nomes que começam com `.` ou `_`. Você pode alterar essas regras nas configurações de gerenciamento.

## Propriedade folder-nodes

```yaml
folder-nodes:
  - order=manual
  - rank=1024
  - hidden=true
```

A lista de texto `folder-nodes` na nota do nó armazena apenas opções diferentes do padrão: `order=manual` ativa a ordem manual dos filhos, `rank=N` guarda a posição do próprio nó entre os filhos do mesmo nó pai e `hidden=true` oculta o nó e seus descendentes gerenciados. Valores padrão não são escritos; sem opções a propriedade é removida. Os campos antigos `folderNodeChildrenSort`, `folderNodeSiblingRank` e `folderNodeHidden` continuam sendo lidos. A migração não ocorre automaticamente. Atualize todos os dispositivos e confira a prévia em “Gerenciamento” antes de confirmar.

## Propriedade icon

A propriedade icon da nota do nó aceita, em ordem de preferência, imagens do cofre, ícones Lucide, caracteres e emojis. color: muda a cor de caracteres e Lucide ou funciona como cor reserva. Veja uma prévia no painel de configurações.

```yaml
icon:
  - "[[Assets/project.svg]]"
  - "lucide:folder-tree"
  - 文
  - "color:#7c3aed"
```

## Limitações

A mesclagem move os itens da pasta de origem para a pasta de destino, acrescenta o corpo da nota do nó de origem ao final da nota de destino e remove a pasta de origem conforme a opção de exclusão de arquivos definida no Obsidian.

**Antes de mesclar nós:** salve e feche as notas de origem, destino e todas as notas Markdown que serão movidas. A verificação recusa links relativos compatíveis como `../Reference.md` se o destino mudar ou a sintaxe não puder ser verificada com segurança, incluindo definições relativas cujo destino começa na linha seguinte. Os links não são reescritos automaticamente. Corrija os links indicados antes de tentar novamente, mantenha uma cópia recuperável das notas importantes e confira links e anexos após uma mesclagem bem-sucedida.

A identidade do nó é o caminho atual do cofre, não um ID permanente. README.md, index.md ou _A.md não substituem A/A.md. Uma mesclagem é interrompida quando há conflito de caminho ou frontmatter. Não há busca de imagens remotas, miniaturas PDF/vídeo, prévia HEIC/HEIF nem reprodução integrada de mídia. O Android não tem arrastar e soltar como no computador. Gráficos grandes usam Canvas sem omitir a hierarquia.

## Privacidade e segurança

**Ocultar**: hidden=true na propriedade folder-nodes oculta o nó e seus descendentes apenas nas visualizações do Folder Nodes no Explorador, no Conteúdo dos Nós e no grafo de nós. A busca e a abertura direta do Obsidian continuam funcionando. **Não gerenciado**: o Folder Nodes não executa operações estruturais nesses itens, mas não os esconde nem apaga.

Mover ou excluir normalmente afeta o arquivo ou pasta selecionados. Já renomear a pasta ou a nota homônima de um nó completo sincroniza a outra parte quando não há ambiguidade. Ações do "nó que contém a nota" afetam explicitamente o nó inteiro. Organização em lote e migração de propriedades mostram uma prévia antes da gravação; a verificação de integridade é somente leitura. Conflitos interrompem a ação, sem tentar adivinhar a solução. A exclusão de um nó completo segue a opção de exclusão de arquivos definida no Obsidian.

O processamento é local: o plugin não envia conteúdo do cofre nem faz solicitações de rede. Links só são gravados na área de transferência após uma ação explícita de copiar; o plugin nunca lê a área de transferência. Configurações e exclusões ficam em data.json.

## Desenvolvimento

Para desenvolver, use Node.js 24.19.0 e npm 11.17.0. Execute `npm ci`, `npm run check` e `npm run release:check`. Os documentos técnicos completos estão disponíveis em inglês e chinês simplificado.

```bash
npm ci
npm run check
npm run release:check
```

## Suporte

Dúvidas: [Q&A](https://github.com/ZHYX91/obsidian-folder-nodes/discussions/categories/q-a). Sugestões: [Ideas](https://github.com/ZHYX91/obsidian-folder-nodes/discussions/categories/ideas). Erros: [GitHub Issues](https://github.com/ZHYX91/obsidian-folder-nodes/issues/new/choose). Informe versões, sistema e passos para reproduzir, mas retire caminhos e conteúdo privados.

## Licença

[MIT](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/LICENSE) © ZhengYX
