# STUCK

Ferramenta para cruzar a Base de mercadorias paradas com a exportação SPX e acompanhar um histórico de BRs.

## Como usar

1. Acesse o site publicado ou execute `python3 -m http.server 8000` e abra `http://localhost:8000`.
2. Expanda **Importar e atualizar arquivos** e selecione uma **Base** válida (CSV com coluna `TN` e BRs não vazias e sem duplicatas). A importação da exportação do SPX só é liberada após a validação da Base. Clique em **Copiar BRs da Base** para copiar os códigos, um por linha, e colá-los no SPX. Depois selecione a exportação do SPX (CSV com `SLS Tracking Number`). A cópia usa somente a Base selecionada, não o histórico, e depende da permissão de acesso à área de transferência.
3. O cruzamento é automático: ocorre assim que os dois arquivos estão selecionados e é refeito sempre que um deles é substituído. Um indicador aparece enquanto a ferramenta processa os arquivos.
4. No histórico, filtre por cidade, entregador, Status SPX, estação atual, avaria, cor, seleção e faixa de dias na estação; pesquise por qualquer dado exibido ou ordene por dias, valor, data ou BR. Clique em **Detalhes** para consultar todos os campos usados, incluindo os vazios. A seleção é temporária; as cores ficam salvas. O CSV exportado contém todo o histórico, mesmo com filtros ativos.

Os indicadores no topo são recalculados para o conjunto filtrado: quantidade, valor total da coluna `Valor`, média de dias na estação, mercadorias com 7 ou mais dias na estação, avarias informadas e BRs encontradas no SPX. Da Base são usados apenas BR, Cidade, Entregador, Valor e Avaria; as demais colunas, inclusive o Status da Base, são descartadas na importação e não são exibidas, pois o Status que importa é o atualizado do SPX. A tabela mostra esses dados junto dos campos de acompanhamento do SPX (Status, motivo, estação atual, entrada na estação, esperas, tentativas, Shopee Order SN, datas e metas de SLA, destino da devolução e estação de coleta). **Detalhes** exibe todas as colunas usadas. “Dias na estação” é calculado na tela a partir de `Current Station Received Time` do SPX (formato `DD-MM-AAAA HH:mm`); sem essa data, aparece “Não informado”.

O histórico mantém os dados da última importação de cada BR, inclusive mercadorias que não aparecem mais na Base. Cada nova importação substitui os dados daquela BR, sem manter versões anteriores. Se a atualização falhar, a tabela continua mostrando a última versão salva. O horário exibido indica quando os dados daquela BR foram importados; as contagens da última importação são zeradas ao recarregar a página.

O histórico e as cores ficam apenas neste navegador e dispositivo, sem backup automático. O IndexedDB permite armazenar mais dados que o armazenamento anterior, mas continua sujeito ao espaço e às regras do navegador; se faltar espaço, a operação falha e o histórico anterior é preservado. Na primeira abertura, os dados anteriores são copiados para o IndexedDB sem apagar a cópia original. Limpar os dados do navegador ou usar navegação privada pode apagá-los; trocar de navegador ou dispositivo não os transfere. **Limpar arquivos** não apaga o histórico. Arquivos CSV não são guardados nem enviados a um servidor, mas os campos importados são armazenados no navegador; evite compartilhar o dispositivo ou incluir dados sensíveis desnecessários.

A tabela mantém a BR fixa durante a rolagem horizontal e apresenta até 100 mercadorias por página. A caixa no cabeçalho seleciona as mercadorias visíveis naquela página. A busca considera todo o histórico.

Os ícones ficam em `assets/icons` e o ícone da aba do navegador é `favicon.svg`.

Os registros de tratamento da versão anterior permanecem no navegador. Os códigos BR são trazidos para o histórico, mas os dados que não eram armazenados anteriormente só aparecem após nova importação. O aviso na tela permite baixar os registros anteriores em JSON; o tratamento anterior não é exibido ou alterado pela nova interface.

O cruzamento usa o código TN/BR, removendo espaços externos e ignorando diferenças entre maiúsculas e minúsculas. Todos os Status são mantidos. As colunas do SPX recebem o prefixo `SPX:`. Cabeçalhos duplicados, códigos vazios ou repetidos, aspas malformadas e registros com quantidade incorreta de campos são informados como erros.

## Testes

Requer Node.js 18 ou superior. Execute `npm install` e `npm test`.
