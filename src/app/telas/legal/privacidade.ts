import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CONTATO, RESPONSAVEL, TEXTOS_LEGAIS_DESDE } from '../../legal';

@Component({
  selector: 'app-privacidade',
  imports: [RouterLink],
  styleUrl: './pagina-legal.scss',
  template: `
    <main>
      <a routerLink="/">Voltar ao app</a>
      <h1>Política de privacidade</h1>
      <p class="data">Vale desde {{ desde }}.</p>
      <p>O Plano de Vida ajuda você a organizar seu dinheiro. Seus dados servem só para isso: não há anúncios, não vendemos nem repassamos dados, e o app não se conecta ao seu banco.</p>

      <h2>O que guardamos</h2>
      <ul>
        <li><strong>Sua conta:</strong> e-mail e, se você entra com o Google, nome e foto do perfil. A senha, se houver, fica com o serviço de login do Google; nós não a vemos.</li>
        <li><strong>O que você lança:</strong> contas, cartões, lançamentos, metas, patrimônio e configurações.</li>
        <li><strong>Uso do app:</strong> data do primeiro e do último acesso, da última alteração, versão e se é o site ou o Android.</li>
        <li><strong>Relatos:</strong> o que você escrever em "Relatar problema" e, só se você deixar marcado, os últimos erros do app.</li>
      </ul>
      <p>Os extratos que você importa são lidos no seu aparelho. O arquivo não é enviado; só são guardados os lançamentos que você confirmar.</p>

      <p><strong>Avisos do celular (só no Android, desligado de início):</strong> se você ligar "Sugerir lançamentos", o app lê neste aparelho os avisos do Mercado Pago. O Android libera o acesso aos avisos de todos os apps, mas o Plano de Vida descarta os outros na hora. O texto do aviso não é enviado; só é guardado o lançamento que você confirmar.</p>

      <h2>Quem pode ver</h2>
      <ul>
        <li><strong>Outras pessoas que usam o app:</strong> não veem nada seu.</li>
        <li><strong>Quem administra o app:</strong> vê no app a lista de contas (e-mail, nome e dados de uso) e os relatos. Seus dados financeiros não aparecem no app, mas <strong>quem administra o banco de dados tem acesso técnico a eles</strong>. Esse acesso só é usado para corrigir um problema a seu pedido, proteger o serviço ou cumprir a lei.</li>
        <li><strong>Google (Firebase):</strong> hospeda o app, o login e o banco de dados, que fica em São Paulo. O login pode ser processado em outros países.</li>
        <li><strong>GitHub:</strong> o app Android consulta esse site para saber se há versão nova. Nenhum dado seu vai junto, além do que toda conexão mostra, como o endereço IP.</li>
      </ul>

      <h2>No seu aparelho</h2>
      <p>O app guarda uma cópia dos seus dados no aparelho, para funcionar sem internet. <strong>Sair da conta não apaga essa cópia.</strong> Em um aparelho que não é seu, limpe os dados do site ou do app depois de usar.</p>

      <h2>Por quanto tempo</h2>
      <p>Enquanto você tiver a conta. O que vai para a Lixeira é apagado depois de 30 dias, quando você abre o app. Ao excluir a conta, apagamos tudo na hora; os sistemas do Google podem levar algum tempo para eliminar cópias internas.</p>

      <h2>Seus direitos</h2>
      <ul>
        <li><strong>Ver e levar seus dados:</strong> em Ajustes, baixe a cópia completa ou o Excel.</li>
        <li><strong>Corrigir:</strong> edite direto no app.</li>
        <li><strong>Excluir:</strong> em <strong>Ajustes &gt; Excluir minha conta</strong>, ou em <a routerLink="/excluir-conta">Excluir conta</a> depois de entrar.</li>
      </ul>
      <p>A Lei Geral de Proteção de Dados (LGPD) garante esses e outros direitos. Usamos seus dados para prestar o serviço que você pediu. Se achar que algo não foi respeitado, você também pode procurar a Autoridade Nacional de Proteção de Dados (ANPD).</p>

      <h2>Quem responde e contato</h2>
      <p>@if (responsavel) { Responsável: {{ responsavel }}. } @if (contato) { Fale pelo e-mail <a [href]="'mailto:' + contato">{{ contato }}</a> ou, } @else { Fale conosco } dentro do app, em <strong>Ajustes &gt; Relatar problema</strong>.</p>

      <h2>Mudanças</h2>
      <p>Se esta política mudar, a data no começo da página muda, e mudanças importantes serão avisadas no app.</p>
      <p><a routerLink="/termos">Termos de uso</a></p>
    </main>
  `,
})
export class Privacidade {
  protected readonly desde = TEXTOS_LEGAIS_DESDE;
  protected readonly responsavel = RESPONSAVEL;
  protected readonly contato = CONTATO;
}
