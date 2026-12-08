export type LoginCampaign={id:string;title:string;subtitle:string;label:string;color:string;festive?:'CHRISTMAS'|'NEW_YEAR';startsAt?:string;endsAt?:string;published?:boolean;revision?:number};
export const monthlyCampaigns:LoginCampaign[]=[
 {id:'JAN',label:'Janeiro Branco',title:'Cuidar da mente também é cuidar da vida.',subtitle:'A Fortuno valoriza o acolhimento, o diálogo e a saúde emocional.',color:'#dbe5ef'},
 {id:'FEB',label:'Fevereiro Roxo',title:'Informação aproxima. Empatia transforma.',subtitle:'A Fortuno apoia a conscientização e o cuidado com a saúde em todas as fases.',color:'#b49cda'},
 {id:'MAR',label:'Março Lilás',title:'Prevenção é um compromisso com você.',subtitle:'A Fortuno incentiva o cuidado contínuo com a saúde da mulher.',color:'#c29bd7'},
 {id:'APR',label:'Abril Azul',title:'Respeitar as diferenças faz parte de quem somos.',subtitle:'A Fortuno acredita em inclusão, escuta e respeito às pessoas autistas.',color:'#77b8ea'},
 {id:'MAY',label:'Maio Amarelo',title:'No trânsito, cada cuidado conta.',subtitle:'A Fortuno apoia escolhas responsáveis e o respeito à vida.',color:'#f3cb65'},
 {id:'JUN',label:'Junho Vermelho',title:'Um gesto seu pode fazer a diferença.',subtitle:'A Fortuno apoia a doação de sangue e a solidariedade.',color:'#e98c99'},
 {id:'JUL',label:'Julho Amarelo',title:'Conhecimento é um caminho para o cuidado.',subtitle:'A Fortuno apoia a conscientização sobre as hepatites virais.',color:'#edc76e'},
 {id:'AUG',label:'Agosto Dourado',title:'Acolher também é apoiar quem cuida.',subtitle:'A Fortuno valoriza o apoio à amamentação e às famílias.',color:'#d9b76b'},
 {id:'SEP',label:'Setembro Amarelo',title:'Sua vida importa. Você merece ser ouvido.',subtitle:'A Fortuno incentiva a escuta, o acolhimento e a busca de apoio.',color:'#f1cf72'},
 {id:'OCT',label:'Outubro Rosa',title:'Seu cuidado merece espaço na agenda.',subtitle:'A Fortuno apoia a conscientização sobre o câncer de mama e o cuidado com a saúde.',color:'#eaa4c6'},
 {id:'NOV',label:'Novembro Azul',title:'Cuidar da saúde é uma atitude para a vida.',subtitle:'A Fortuno incentiva o cuidado integral com a saúde do homem.',color:'#87b9e7'},
 {id:'DEC',label:'Dezembro Vermelho',title:'Respeito, informação e prevenção.',subtitle:'A Fortuno apoia o cuidado, a prevenção às ISTs e o combate ao preconceito.',color:'#e69b9f'},
];
export function campaignsForDate(now=new Date()){
 const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(now),month=Number(day.slice(5,7));const rows=[monthlyCampaigns[month-1]];
 if(month===12)rows.unshift(Number(day.slice(8))<=25?{id:'CHRISTMAS',label:'Boas festas',title:'O melhor do Natal está nas conexões que construímos.',subtitle:'A Fortuno deseja um Natal de paz, cuidado e bons momentos ao lado de quem importa.',color:'#e6c27a',festive:'CHRISTMAS'}:{id:'NEW_YEAR',label:'Um novo ciclo',title:'Que o próximo ano traga novas possibilidades.',subtitle:'A Fortuno deseja um ano de saúde, boas conquistas e caminhos compartilhados.',color:'#e6c27a',festive:'NEW_YEAR'});
 return rows;
}
