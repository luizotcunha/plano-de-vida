import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TEXTOS_LEGAIS_DESDE } from '../../legal';

@Component({
  selector: 'app-termos',
  imports: [RouterLink],
  styleUrl: './pagina-legal.scss',
  template: `
    <main>
      <a routerLink="/">Voltar ao app</a>
      <h1>Termos de uso</h1>
      <p class="data">Valem desde {{ desde }}.</p>
      <p>Ao entrar no Plano de Vida, você concorda com estes termos e com a <a routerLink="/privacidade">política de privacidade</a>.</p>

      <h2>O que o app faz</h2>
      <p>Organiza os valores que você lança ou importa e faz contas com eles. O app não é banco, não movimenta dinheiro e não paga suas contas.</p>

      <h2>Não é recomendação</h2>
      <p>Projeções, previsões, alertas e calculadoras são estimativas feitas com os dados e as premissas que você informa. Não são recomendação de investimento nem aconselhamento financeiro, contábil ou jurídico. Confira os valores com o seu banco antes de decidir.</p>

      <h2>Sua conta</h2>
      <ul>
        <li>O app é para maiores de 18 anos.</li>
        <li>Cuide da sua senha e do seu aparelho. Quem tiver acesso a eles vê seus dados.</li>
        <li>Lance só dados seus ou que você tenha permissão para usar.</li>
        <li>Não tente acessar dados de outras pessoas nem atrapalhar o funcionamento do serviço. Contas usadas assim podem ser encerradas.</li>
      </ul>

      <h2>Disponibilidade</h2>
      <p>O app é gratuito e está em teste. Ele pode falhar, ficar fora do ar, mudar ou ser encerrado. <strong>Baixe uma cópia dos seus dados de vez em quando</strong>, em Ajustes. Se o serviço for encerrado, avisaremos no app com antecedência para você baixar seus dados.</p>

      <h2>Encerrar</h2>
      <p>Você pode parar quando quiser e excluir a conta em Ajustes. Nada nestes termos tira os direitos que a lei garante a você.</p>
    </main>
  `,
})
export class Termos {
  protected readonly desde = TEXTOS_LEGAIS_DESDE;
}
