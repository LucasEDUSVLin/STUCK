# STUCK

Ferramenta para cruzar a Base de mercadorias paradas com a exportação SPX e acompanhar um histórico de BRs.

## Como usar

1. Acesse o site publicado ou execute `python3 -m http.server 8000` e abra `http://localhost:8000`.
2. Na página de acesso, entre ou selecione **Criar conta**. Para compartilhar o histórico entre seus dispositivos, use a mesma conta em cada um e confirme o e-mail quando solicitado. O nome é opcional no cadastro e pode ser alterado no menu da conta no cabeçalho. Nesse menu, adicione ou substitua a foto de perfil por um arquivo JPEG, PNG ou WebP de até 3 MB. A foto é privada e fica disponível na mesma conta em outros dispositivos; sem foto, aparece a inicial do nome com uma cor pastel estável por conta. Para trabalhar sem conta, escolha **Continuar apenas neste navegador**.
3. Expanda **Importar e atualizar arquivos** e selecione uma **Base** válida (CSV com coluna `TN` e BRs não vazias e sem duplicatas). A importação da exportação do SPX só é liberada após a validação da Base. Clique em **Copiar BRs da Base** para copiar os códigos, um por linha, e colá-los no SPX. Depois selecione a exportação do SPX (CSV com `SLS Tracking Number`). A cópia usa somente a Base selecionada, não o histórico, e depende da permissão de acesso à área de transferência.
4. O cruzamento é automático: ocorre assim que os dois arquivos estão selecionados e é refeito sempre que um deles é substituído. Um indicador aparece enquanto a ferramenta processa os arquivos. Notificações temporárias confirmam cópias, cruzamentos e gravações ou informam falhas; as mensagens também permanecem nas respectivas seções.
5. No histórico, filtre por cidade, entregador, Status SPX, estação atual, avaria, cor, seleção e faixa de dias na estação; pesquise por qualquer dado exibido ou ordene por dias, valor, data ou BR. Clique em **Detalhes** para consultar todos os campos usados, incluindo os vazios. A seleção é temporária; as cores ficam salvas.

Os indicadores no topo são recalculados para o conjunto filtrado: quantidade, valor total da coluna `Valor`, média de dias na estação, mercadorias com 7 ou mais dias na estação, avarias informadas e BRs encontradas no SPX. O total é indicado como parcial quando há valores ausentes ou inválidos; quando nenhum valor está disponível, aparece “Não informado”. Valores inválidos são exibidos como importados. Da Base são usados apenas BR, Cidade, Entregador, Valor e Avaria; as demais colunas, inclusive o Status da Base, são descartadas na importação e não são exibidas, pois o Status que importa é o atualizado do SPX. A tabela mostra esses dados junto dos campos de acompanhamento do SPX (Status, motivo, estação atual, entrada na estação, esperas, tentativas, Shopee Order SN, datas e metas de SLA, destino da devolução e estação de coleta). **Detalhes** exibe todas as colunas usadas. “Dias na estação” é calculado na tela a partir de `Current Station Received Time` do SPX (formato `DD-MM-AAAA HH:mm`), usando o horário local do dispositivo; se a data estiver ausente, inválida ou no futuro, aparece “Não informado”.

O histórico mantém os dados da última importação de cada BR, inclusive mercadorias que não aparecem mais na Base. Cada nova importação substitui os dados daquela BR, sem manter versões anteriores. Se a atualização falhar, a tabela continua mostrando a última versão salva. O horário exibido indica quando os dados daquela BR foram importados; as contagens da última importação são zeradas ao recarregar a página.

Com login, o histórico e as cores são armazenados no Supabase e protegidos por políticas que limitam o acesso à conta autenticada. Os arquivos CSV são processados no navegador, mas os campos das mercadorias são enviados ao Supabase. As alterações são salvas imediatamente, e o cabeçalho mostra se o salvamento foi confirmado ou falhou. O histórico é consultado ao entrar, quando a página volta a ficar visível e a cada hora enquanto estiver aberta e visível; para consultar antes, recarregue a página. O horário da última atualização dos arquivos usa as datas das importações registradas pelo relógio do dispositivo que as fez; não é o horário das alterações de cor. As alterações exigem conexão; uma falha de gravação é informada e não é salva automaticamente para envio posterior. Não há histórico de versões ou backup automático independente.

Sem login, histórico e cores ficam apenas neste navegador e dispositivo, acessíveis a outras pessoas que usem o mesmo perfil do navegador. O IndexedDB está sujeito ao espaço e às regras do navegador; limpar os dados do navegador ou usar navegação privada pode apagá-los. O histórico local é separado da conta e não é transferido para ela. Ao sair, a ferramenta retorna à página de acesso; os dados locais permanecem acessíveis por **Continuar apenas neste navegador**. **Limpar arquivos** não apaga o histórico.

A tabela mantém a BR fixa durante a rolagem horizontal e apresenta até 100 mercadorias por página. A caixa no cabeçalho seleciona as mercadorias visíveis naquela página. A busca considera todo o histórico.

Os ícones ficam em `assets/icons` e o ícone da aba do navegador é `favicon.svg`.

Os registros de tratamento da versão anterior permanecem no navegador. Os códigos BR são trazidos para o histórico, mas os dados que não eram armazenados anteriormente só aparecem após nova importação. O aviso na tela permite baixar os registros anteriores em JSON; o tratamento anterior não é exibido ou alterado pela nova interface.

O cruzamento usa o código TN/BR, removendo espaços externos e ignorando diferenças entre maiúsculas e minúsculas. Todos os Status são mantidos. As colunas do SPX recebem o prefixo `SPX:`. Cabeçalhos duplicados, códigos vazios ou repetidos, aspas malformadas e registros com quantidade incorreta de campos são informados como erros.

## Testes

Requer Node.js 18 ou superior. Execute `npm install` e `npm test`. Após atualizar o cliente Supabase, execute `npm run build` e inclua os arquivos gerados em `vendor/`.

Para configurar um novo projeto Supabase, execute `supabase/setup.sql` e `supabase/profile-photos.sql` no SQL Editor, configure Authentication para e-mail e senha e defina a URL do site em Authentication → URL Configuration. A URL do projeto e a chave publicável ficam em `src/client.js`; nunca coloque a chave secreta ou `service_role` no aplicativo. A confirmação de e-mail depende da configuração de autenticação e envio do projeto.
