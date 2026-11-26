PRAGMA foreign_keys = ON;
BEGIN;
CREATE TABLE `alternativas` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `pergunta_id` int NOT NULL,
  `texto` varchar(500) NOT NULL,
  `correta` tinyint(1) NOT NULL DEFAULT '0',
  CONSTRAINT `alternativas_ibfk_1` FOREIGN KEY (`pergunta_id`) REFERENCES `perguntas` (`id`)
);

CREATE TABLE `participantes` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `nome` varchar(100) NOT NULL,
  `data_entrada` datetime DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE `participantes_salas` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `participante_id` int NOT NULL,
  `sala_id` int NOT NULL,
  `data_entrada` datetime(3) DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now')),
  UNIQUE (`participante_id`,`sala_id`),
  CONSTRAINT `participantes_salas_ibfk_1` FOREIGN KEY (`participante_id`) REFERENCES `participantes` (`id`),
  CONSTRAINT `participantes_salas_ibfk_2` FOREIGN KEY (`sala_id`) REFERENCES `salas` (`id`)
);

CREATE TABLE `participantes_sessoes` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `sessao_id` int NOT NULL,
  `participante_id` int NOT NULL,
  `pronto` tinyint(1) NOT NULL DEFAULT '0',
  `entrou_em` datetime(3) DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now')),
  UNIQUE (`sessao_id`,`participante_id`),
  CONSTRAINT `participantes_sessoes_ibfk_1` FOREIGN KEY (`sessao_id`) REFERENCES `sessoes_quiz` (`id`),
  CONSTRAINT `participantes_sessoes_ibfk_2` FOREIGN KEY (`participante_id`) REFERENCES `participantes` (`id`)
);

CREATE TABLE `perguntas` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `tema_id` int NOT NULL,
  `enunciado` text NOT NULL,
  CONSTRAINT `perguntas_ibfk_1` FOREIGN KEY (`tema_id`) REFERENCES `temas` (`id`)
);

CREATE TABLE `quizzes` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `titulo` varchar(150) NOT NULL,
  `descricao` text,
  `tema_id` int DEFAULT NULL,
  `ativo` tinyint(1) NOT NULL DEFAULT '1',
  CONSTRAINT `quizzes_ibfk_1` FOREIGN KEY (`tema_id`) REFERENCES `temas` (`id`)
);

CREATE TABLE `respostas` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `participante_sala_id` int NOT NULL,
  `pergunta_id` int NOT NULL,
  `alternativa_id` int NOT NULL,
  `tempo_resposta_ms` int NOT NULL,
  `pontos` int NOT NULL DEFAULT '0',
  `data_resposta` datetime(3) DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now')),
  UNIQUE (`participante_sala_id`,`pergunta_id`),
  CONSTRAINT `respostas_ibfk_1` FOREIGN KEY (`participante_sala_id`) REFERENCES `participantes_salas` (`id`),
  CONSTRAINT `respostas_ibfk_2` FOREIGN KEY (`pergunta_id`) REFERENCES `perguntas` (`id`),
  CONSTRAINT `respostas_ibfk_3` FOREIGN KEY (`alternativa_id`) REFERENCES `alternativas` (`id`)
);

CREATE TABLE `respostas_sessoes` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `participante_sessao_id` int NOT NULL,
  `pergunta_id` int NOT NULL,
  `alternativa_id` int DEFAULT NULL,
  `tempo_resposta_ms` int NOT NULL DEFAULT '0',
  `pontos` int NOT NULL DEFAULT '0',
  `data_resposta` datetime(3) DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now')),
  UNIQUE (`participante_sessao_id`,`pergunta_id`),
  CONSTRAINT `respostas_sessoes_ibfk_1` FOREIGN KEY (`participante_sessao_id`) REFERENCES `participantes_sessoes` (`id`),
  CONSTRAINT `respostas_sessoes_ibfk_2` FOREIGN KEY (`pergunta_id`) REFERENCES `perguntas` (`id`),
  CONSTRAINT `respostas_sessoes_ibfk_3` FOREIGN KEY (`alternativa_id`) REFERENCES `alternativas` (`id`)
);

CREATE TABLE `resultados` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `participante_sala_id` int NOT NULL,
  `total_pontos` int NOT NULL DEFAULT '0',
  `total_acertos` int NOT NULL DEFAULT '0',
  `tempo_total_ms` int NOT NULL DEFAULT '0',
  `data_finalizacao` datetime DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (`participante_sala_id`),
  CONSTRAINT `resultados_ibfk_1` FOREIGN KEY (`participante_sala_id`) REFERENCES `participantes_salas` (`id`)
);

CREATE TABLE `resultados_sessoes` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `participante_sessao_id` int NOT NULL,
  `total_pontos` int NOT NULL DEFAULT '0',
  `total_acertos` int NOT NULL DEFAULT '0',
  `tempo_total_ms` int NOT NULL DEFAULT '0',
  `data_atualizacao` datetime DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (`participante_sessao_id`),
  CONSTRAINT `resultados_sessoes_ibfk_1` FOREIGN KEY (`participante_sessao_id`) REFERENCES `participantes_sessoes` (`id`)
);

CREATE TABLE `salas` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `codigo` varchar(20) NOT NULL,
  `data_criacao` datetime DEFAULT CURRENT_TIMESTAMP,
  `status` TEXT NOT NULL DEFAULT 'aguardando' CHECK (status IN ('aguardando','em_andamento','encerrada')),
  `capacidade` int NOT NULL DEFAULT '10',
  UNIQUE (`codigo`)
);

CREATE TABLE `sessoes_quiz` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `quiz_id` int NOT NULL,
  `status` TEXT NOT NULL DEFAULT 'aguardando' CHECK (status IN ('aguardando','em_andamento','encerrada')),
  `capacidade` int NOT NULL DEFAULT '10',
  `criada_em` datetime DEFAULT CURRENT_TIMESTAMP,
  `iniciada_em` datetime DEFAULT NULL,
  CONSTRAINT `sessoes_quiz_ibfk_1` FOREIGN KEY (`quiz_id`) REFERENCES `quizzes` (`id`)
);

CREATE TABLE `temas` (
  `id` INTEGER PRIMARY KEY AUTOINCREMENT,
  `nome` varchar(150) NOT NULL,
  UNIQUE (`nome`)
);

INSERT INTO `temas` VALUES (1,'Phishing e engenharia social'),(6,'Proteção de dados e informações confidenciais'),(2,'Riscos de software e aplicativos desconhecidos'),(3,'Segurança de dispositivos e estações de trabalho'),(4,'Segurança do uso de IA'),(5,'Senhas seguras e MFA');

INSERT INTO `quizzes` VALUES (1,'Phishing e engenharia social','Quiz de segurança digital: Phishing e engenharia social',1,1),(2,'Proteção de dados e informações confidenciais','Quiz de segurança digital: Proteção de dados e informações confidenciais',6,1),(3,'Riscos de software e aplicativos desconhecidos','Quiz de segurança digital: Riscos de software e aplicativos desconhecidos',2,1),(4,'Segurança de dispositivos e estações de trabalho','Quiz de segurança digital: Segurança de dispositivos e estações de trabalho',3,1),(5,'Segurança do uso de IA','Quiz de segurança digital: Segurança do uso de IA',4,1),(6,'Senhas seguras e MFA','Quiz de segurança digital: Senhas seguras e MFA',5,1);

INSERT INTO `perguntas` VALUES (1,1,'O que fazer ao receber um link suspeito?'),(2,1,'Qual é a atitude mais segura ao receber um e-mail suspeito solicitando sua senha?');

INSERT INTO `alternativas` VALUES (1,1,'Clicar imediatamente no link',0),(2,1,'Informar seus dados pessoais',0),(3,1,'Verificar a origem da mensagem',1),(4,1,'Compartilhar o link com amigos',0),(5,2,'Responder ao e-mail com sua senha.',0),(6,2,'Clicar no link recebido.',0),(7,2,'Acessar diretamente o site oficial.',1),(8,2,'Encaminhar o e-mail para outras pessoas.',0);

INSERT INTO perguntas (tema_id, enunciado) VALUES
(1, 'Você recebe um SMS dizendo que seu CPF será bloqueado hoje e indicando o link "receita-regulariza.xyz". Qual é a atitude mais segura?');

INSERT INTO alternativas (pergunta_id, texto, correta) VALUES
(3, 'Clicar no link apenas para conferir se seu nome aparece na página.', 0),
(3, 'Apagar a mensagem sem clicar e consultar diretamente o portal oficial gov.br.', 1),
(3, 'Abrir o link na aba anônima, pois ela bloqueia sites falsos.', 0),
(3, 'Encaminhar no grupo da empresa para ver se mais alguém recebeu.', 0);

INSERT INTO perguntas (tema_id, enunciado) VALUES
(1, 'Um e-mail supostamente do suporte de TI pede sua senha corporativa em até 30 minutos para evitar bloqueio. O que fazer?');

INSERT INTO alternativas (pergunta_id, texto, correta) VALUES
(4, 'Confirmar a solicitação por um canal interno oficial do TI antes de clicar em qualquer link.', 1),
(4, 'Responder o e-mail informando apenas a senha antiga.', 0),
(4, 'Preencher o formulário rapidamente para não perder o acesso.', 0),
(4, 'Baixar o anexo enviado no e-mail para checar as instruções.', 0);

INSERT INTO perguntas (tema_id, enunciado) VALUES
(1, 'Um conhecido pede pelo WhatsApp um código de 6 dígitos que chegou no seu SMS "por engano". O que está acontecendo?');

INSERT INTO alternativas (pergunta_id, texto, correta) VALUES
(5, 'Um erro normal de cadastro da operadora; pode enviar o código.', 0),
(5, 'Confirmação de entrega de encomenda dos Correios.', 0),
(5, 'Tentativa de sequestro/clonagem da sua conta usando seu código de verificação.', 1),
(5, 'Atualização automática do aplicativo do WhatsApp.', 0);

INSERT INTO perguntas (tema_id, enunciado) VALUES
(2, 'Qual é o principal risco ao baixar aplicativos em formato .APK ou .EXE fora das lojas e sites oficiais?');

INSERT INTO alternativas (pergunta_id, texto, correta) VALUES
(6, 'O arquivo pode conter trojans, spyware ou ransomware que roubam dados e senhas.', 1),
(6, 'O único risco é o aplicativo ocupar um pouco mais de espaço em disco.', 0),
(6, 'O sistema operacional sempre remove qualquer vírus antes da instalação.', 0),
(6, 'Não há risco se o link tiver sido enviado por um amigo.', 0);

INSERT INTO perguntas (tema_id, enunciado) VALUES
(2, 'Um aplicativo de lanterna no celular solicita permissão para acessar seus contatos, SMS e microfone. Como agir?');

INSERT INTO alternativas (pergunta_id, texto, correta) VALUES
(7, 'Aceitar todas as permissões para o app funcionar melhor.', 0),
(7, 'Negar as permissões desnecessárias e desinstalar o aplicativo suspeito.', 1),
(7, 'Aceitar agora e revogar apenas no mês seguinte.', 0),
(7, 'Desligar o Wi-Fi apenas durante a instalação.', 0);

INSERT INTO perguntas (tema_id, enunciado) VALUES
(2, 'Por que instalar softwares piratas ou "cracks" em computadores corporativos é extremamente perigoso?');

INSERT INTO alternativas (pergunta_id, texto, correta) VALUES
(8, 'Apenas porque o programa pode abrir mais devagar.', 0),
(8, 'Porque ativadores piratas frequentemente instalam backdoors e comprometem toda a rede.', 1),
(8, 'Porque impede o funcionamento do monitor e do teclado.', 0),
(8, 'Não há risco se o antivírus estiver pausado durante a instalação.', 0);

INSERT INTO perguntas (tema_id, enunciado) VALUES
(2, 'Uma janela pop-up no navegador afirma que seu computador está infectado e oferece um "antivírus gratuito" para baixar na hora. O que fazer?');

INSERT INTO alternativas (pergunta_id, texto, correta) VALUES
(9, 'Baixar e executar o arquivo imediatamente para limpar o computador.', 0),
(9, 'Ligar para o número exibido no pop-up e liberar acesso remoto.', 0),
(9, 'Fechar a aba sem baixar nada e usar apenas o antivírus oficial já instalado.', 1),
(9, 'Inserir seu e-mail e senha no aviso para liberar a verificação.', 0);

INSERT INTO perguntas (tema_id, enunciado) VALUES
(2, 'Qual é a prática recomendada antes de instalar uma extensão nova no navegador de trabalho?');

INSERT INTO alternativas (pergunta_id, texto, correta) VALUES
(10, 'Instalar qualquer extensão bem avaliada sem verificar as permissões.', 0),
(10, 'Checar o desenvolvedor, permissões solicitadas e seguir a política de TI da empresa.', 1),
(10, 'Desativar as atualizações automáticas do navegador.', 0),
(10, 'Usar a extensão apenas em abas anônimas.', 0);

INSERT INTO perguntas (tema_id, enunciado) VALUES
(3, 'Você precisa se ausentar da sua mesa de trabalho por alguns minutos. Qual é a medida essencial de segurança?');

INSERT INTO alternativas (pergunta_id, texto, correta) VALUES
(11, 'Apenas minimizar as janelas abertas na tela.', 0),
(11, 'Bloquear a tela do computador (Win+L ou Ctrl+Cmd+Q) antes de sair.', 1),
(11, 'Desligar apenas o monitor e deixar a sessão ativa.', 0),
(11, 'Pedir para o colega ao lado vigiar o teclado.', 0);

INSERT INTO perguntas (tema_id, enunciado) VALUES
(3, 'Você encontra um pendrive sem identificação no estacionamento da empresa. Qual é a atitude correta?');

INSERT INTO alternativas (pergunta_id, texto, correta) VALUES
(12, 'Conectar no computador de trabalho para descobrir quem é o dono.', 0),
(12, 'Não conectar em nenhum equipamento e entregar diretamente à equipe de TI/Segurança.', 1),
(12, 'Testar no seu notebook pessoal primeiro.', 0),
(12, 'Formatar o pendrive e reutilizá-lo para guardar planilhas.', 0);

INSERT INTO perguntas (tema_id, enunciado) VALUES
(3, 'Em um aeroporto ou café, você precisa acessar sistemas internos da empresa. Qual é a opção mais segura?');

INSERT INTO alternativas (pergunta_id, texto, correta) VALUES
(13, 'Usar o Wi-Fi público gratuito sem senha normalmente.', 0),
(13, 'Utilizar dados móveis (4G/5G) ou a VPN corporativa oficial.', 1),
(13, 'Manter o Bluetooth aberto para estabilizar a conexão.', 0),
(13, 'Usar um computador compartilhado do saguão.', 0);

INSERT INTO perguntas (tema_id, enunciado) VALUES
(3, 'Por que manter o sistema operacional e os aplicativos sempre atualizados é fundamental?');

INSERT INTO alternativas (pergunta_id, texto, correta) VALUES
(14, 'Apenas para mudar o visual dos ícones e cores.', 0),
(14, 'Porque atualizações corrigem vulnerabilidades exploradas por atacantes.', 1),
(14, 'Para aumentar a velocidade da internet Wi-Fi.', 0),
(14, 'Não é necessário atualizar se o computador tiver senha de login.', 0);

INSERT INTO perguntas (tema_id, enunciado) VALUES
(3, 'Qual prática ajuda a proteger os arquivos de um notebook corporativo em caso de furto ou perda?');

INSERT INTO alternativas (pergunta_id, texto, correta) VALUES
(15, 'Criptografia de disco (BitLocker/FileVault) e bloqueio automático por inatividade.', 1),
(15, 'Salvar a senha em um post-it colado na parte inferior do notebook.', 0),
(15, 'Deixar o login automático ativado para agilizar o uso.', 0),
(15, 'Desativar o firewall para economizar bateria.', 0);

INSERT INTO perguntas (tema_id, enunciado) VALUES
(4, 'O que NÃO deve ser inserido em ferramentas públicas de IA generativa sem autorização corporativa?');

INSERT INTO alternativas (pergunta_id, texto, correta) VALUES
(16, 'Dúvidas gerais sobre gramática ou fórmulas públicas de planilhas.', 0),
(16, 'Dados confidenciais, CPFs de clientes, senhas, chaves de API ou código-fonte restrito.', 1),
(16, 'Pedidos de resumo de um texto já publicado na internet.', 0),
(16, 'Sugestões de estrutura para uma apresentação pública.', 0);

INSERT INTO perguntas (tema_id, enunciado) VALUES
(4, 'Por que você deve sempre revisar informações, códigos ou textos gerados por ferramentas de IA?');

INSERT INTO alternativas (pergunta_id, texto, correta) VALUES
(17, 'Porque modelos de IA podem gerar alucinações, dados incorretos ou códigos com falhas de segurança.', 1),
(17, 'Apenas para trocar a fonte do texto.', 0),
(17, 'Não precisa revisar, pois a IA nunca comete erros técnicos.', 0),
(17, 'Somente se o texto tiver mais de 10 páginas.', 0);

INSERT INTO perguntas (tema_id, enunciado) VALUES
(4, 'Um suposto diretor liga com uma voz idêntica à dele exigindo uma transferência urgente fora do procedimento padrão. Que risco envolve essa situação?');

INSERT INTO alternativas (pergunta_id, texto, correta) VALUES
(18, 'Nenhum risco, pois a voz é idêntica à do diretor.', 0),
(18, 'Golpe de clonagem de voz (deepfake de áudio); valide sempre por outro canal oficial.', 1),
(18, 'Apenas ruído na linha telefônica.', 0),
(18, 'Procedimento normal de auditoria surpresa.', 0);

INSERT INTO perguntas (tema_id, enunciado) VALUES
(4, 'O que caracteriza o risco de "Shadow AI" nas empresas?');

INSERT INTO alternativas (pergunta_id, texto, correta) VALUES
(19, 'Uso do modo escuro nos aplicativos corporativos.', 0),
(19, 'Uso de ferramentas de IA não homologadas pelo TI, expondo dados internos sem controle.', 1),
(19, 'Treinamento oficial de segurança com toda a equipe.', 0),
(19, 'Backup criptografado dos servidores na nuvem.', 0);

INSERT INTO perguntas (tema_id, enunciado) VALUES
(4, 'Se você precisa usar IA para melhorar a redação de um relatório com dados sensíveis, qual é a abordagem segura?');

INSERT INTO alternativas (pergunta_id, texto, correta) VALUES
(20, 'Colar a planilha completa com nomes, CPFs e valores reais em qualquer chat gratuito.', 0),
(20, 'Anonimizar/remover dados sensíveis e usar somente ferramentas aprovadas pela empresa.', 1),
(20, 'Tirar foto da tela com o celular pessoal e subir na IA.', 0),
(20, 'Compartilhar sua conta corporativa com colegas para dividir o uso.', 0);

INSERT INTO perguntas (tema_id, enunciado) VALUES
(5, 'Qual das práticas abaixo oferece a melhor proteção para suas contas pessoais e profissionais?');

INSERT INTO alternativas (pergunta_id, texto, correta) VALUES
(21, 'Usar a mesma senha forte em todos os sites para facilitar a memorização.', 0),
(21, 'Criar frases-senha longas e únicas para cada serviço, guardadas em um gerenciador de senhas.', 1),
(21, 'Trocar apenas o último número da mesma senha todo mês (ex.: Senha1, Senha2).', 0),
(21, 'Anotar as senhas em um arquivo de texto na área de trabalho.', 0);

INSERT INTO perguntas (tema_id, enunciado) VALUES
(5, 'Como funciona a Autenticação Multifator (MFA / 2FA) na prática?');

INSERT INTO alternativas (pergunta_id, texto, correta) VALUES
(22, 'Substitui a senha por uma pergunta sobre sua cor favorita.', 0),
(22, 'Exige dois ou mais fatores independentes (como senha + código em app autenticador ou chave física).', 1),
(22, 'Pede para digitar a mesma senha duas vezes seguidas.', 0),
(22, 'Bloqueia o acesso à conta fora do horário comercial.', 0);

INSERT INTO perguntas (tema_id, enunciado) VALUES
(5, 'Por que reutilizar a mesma senha em vários serviços é uma das principais causas de invasão?');

INSERT INTO alternativas (pergunta_id, texto, correta) VALUES
(23, 'Porque se um site vazar sua senha, atacantes testam automaticamente em bancos e e-mails (credential stuffing).', 1),
(23, 'Porque o navegador bloqueia senhas repetidas após 7 dias.', 0),
(23, 'Porque senhas repetidas consomem mais memória do servidor.', 0),
(23, 'Não existe risco se a senha tiver letra maiúscula.', 0);

INSERT INTO perguntas (tema_id, enunciado) VALUES
(5, 'Você começa a receber várias notificações de aprovação de MFA no celular sem estar tentando fazer login (MFA Fatigue). O que fazer?');

INSERT INTO alternativas (pergunta_id, texto, correta) VALUES
(24, 'Aprovar uma vez para as notificações pararem de tocar.', 0),
(24, 'Recusar as solicitações, trocar sua senha imediatamente e avisar o time de segurança.', 1),
(24, 'Desativar o MFA para evitar incômodo.', 0),
(24, 'Ignorar e manter a mesma senha.', 0);

INSERT INTO perguntas (tema_id, enunciado) VALUES
(5, 'Entre as opções abaixo, qual é o segundo fator (2FA) mais resistente a golpes de clonagem de chip (SIM Swap)?');

INSERT INTO alternativas (pergunta_id, texto, correta) VALUES
(25, 'Código enviado apenas por SMS.', 0),
(25, 'Aplicativo autenticador (TOTP) ou chave física de segurança (FIDO2/Passkey).', 1),
(25, 'Data de nascimento do titular.', 0),
(25, 'Número do telefone cadastrado no perfil.', 0);

INSERT INTO perguntas (tema_id, enunciado) VALUES
(6, 'Qual é o objetivo principal da Lei Geral de Proteção de Dados (LGPD — Lei nº 13.709/2018)?');

INSERT INTO alternativas (pergunta_id, texto, correta) VALUES
(26, 'Proibir qualquer empresa de coletar dados na internet.', 0),
(26, 'Proteger os direitos de privacidade e regulamentar o tratamento responsável de dados pessoais.', 1),
(26, 'Substituir o uso de antivírus em computadores públicos.', 0),
(26, 'Permitir o compartilhamento livre de dados de clientes entre empresas.', 0);

INSERT INTO perguntas (tema_id, enunciado) VALUES
(6, 'Você precisa enviar uma planilha com dados pessoais de clientes por e-mail. Qual é a forma mais segura?');

INSERT INTO alternativas (pergunta_id, texto, correta) VALUES
(27, 'Enviar em anexo aberto com cópia para todos os departamentos.', 0),
(27, 'Usar canal seguro/criptografado, limitar o acesso apenas a quem precisa e conferir os destinatários.', 1),
(27, 'Subir o arquivo em um link público aberto na nuvem.', 0),
(27, 'Enviar pelo WhatsApp pessoal para ser mais rápido.', 0);

INSERT INTO perguntas (tema_id, enunciado) VALUES
(6, 'O que significa o princípio da "necessidade" (minimização de dados) na proteção de dados?');

INSERT INTO alternativas (pergunta_id, texto, correta) VALUES
(28, 'Coletar o máximo de dados possível para uso futuro.', 0),
(28, 'Coletar e armazenar apenas os dados estritamente necessários para a finalidade informada.', 1),
(28, 'Guardar cópias impressas de todos os documentos em mesas abertas.', 0),
(28, 'Compartilhar dados apenas em formato PDF.', 0);

INSERT INTO perguntas (tema_id, enunciado) VALUES
(6, 'Qual atitude viola a política de "mesa limpa" e expõe informações confidenciais?');

INSERT INTO alternativas (pergunta_id, texto, correta) VALUES
(29, 'Guardar contratos e relatórios impressos em gavetas trancadas ao fim do expediente.', 0),
(29, 'Deixar documentos com CPFs, crachás ou senhas anotadas visíveis sobre a mesa ou impressora.', 1),
(29, 'Triturar rascunhos com dados pessoais antes do descarte.', 0),
(29, 'Bloquear o computador ao sair para o almoço.', 0);

INSERT INTO perguntas (tema_id, enunciado) VALUES
(6, 'Se você suspeitar de um vazamento ou envio indevido de dados confidenciais, o que deve fazer primeiro?');

INSERT INTO alternativas (pergunta_id, texto, correta) VALUES
(30, 'Apagar os registros e não contar a ninguém para evitar problemas.', 0),
(30, 'Notificar imediatamente a equipe de Segurança da Informação / Encarregado de Dados (DPO).', 1),
(30, 'Esperar uma semana para ver se alguém reclama.', 0),
(30, 'Publicar o ocorrido nas redes sociais da empresa.', 0);
COMMIT;
