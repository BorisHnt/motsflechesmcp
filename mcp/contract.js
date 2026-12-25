const scope=[{type:'oauth2',scopes:['grille:control']}];
const schema=(properties={},required=[])=>({type:'object',properties,required,additionalProperties:false});
const studio_id={type:'string',description:'Identifiant de la page si plusieurs onglets sont connectés.'};
function tool(name,description,props={},required=[],readOnlyHint=true){return {name,description,inputSchema:schema({studio_id,...props},required),annotations:{readOnlyHint,destructiveHint:!readOnlyHint,openWorldHint:false},_meta:{securitySchemes:scope},securitySchemes:scope}}
export const tools=[
 tool('studio_status','Vérifie si une page de mots fléchés est connectée.'),
 tool('get_grid','Lit les mots, dimensions, définitions et la grille générée actuellement.'),
 tool('set_words','Remplace la liste actuelle de mots et définitions.',{mots:{type:'array',minItems:1,maxItems:100,items:schema({mot:{type:'string',minLength:1,maxLength:40},definition:{type:'string',minLength:1,maxLength:150}},['mot','definition'])}},['mots'],false),
 tool('generate_grid','Génère une grille avec les mots actuels et les dimensions indiquées.',{colonnes:{type:'integer',minimum:3,maximum:30},lignes:{type:'integer',minimum:3,maximum:30}},['colonnes','lignes'],false)
];
