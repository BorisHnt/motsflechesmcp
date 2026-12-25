const scope=[{type:'oauth2',scopes:['grille:control']}];
const schema=(properties={},required=[])=>({type:'object',properties,required,additionalProperties:false});
const studio_id={type:'string',description:'Identifiant de la page si plusieurs onglets sont connectés.'};
function tool(name,description,props={},required=[],readOnlyHint=true){return {name,description,inputSchema:schema({studio_id,...props},required),annotations:{readOnlyHint,destructiveHint:!readOnlyHint,openWorldHint:false},_meta:{securitySchemes:scope},securitySchemes:scope}}
export const tools=[
 tool('studio_status','Vérifie si une page de mots fléchés est connectée.'),
 tool('get_grid','Lit la grille, les définitions, les flèches (direction, sortie, départ), les cases doubles, les statistiques de remplissage et les mots de complément. Compatible avec les anciennes pages.'),
 tool('set_words','Remplace la liste actuelle de mots et définitions.',{mots:{type:'array',minItems:1,maxItems:100,items:schema({mot:{type:'string',minLength:1,maxLength:40},definition:{type:'string',minLength:1,maxLength:150}},['mot','definition'])}},['mots'],false),
 tool('generate_grid','Recherche une grille dense avec flèches droites/coudées et définitions doubles. Retourne les statistiques et les mots utilisés ; conserve le meilleur résultat à paramètres identiques.',{colonnes:{type:'integer',minimum:3,maximum:30},lignes:{type:'integer',minimum:3,maximum:30},mots_complementaires:{type:'boolean',description:'Autoriser le dictionnaire complémentaire optionnel. Par défaut : préférence de la page.'},duree_ms:{type:'integer',minimum:1000,maximum:8000,description:'Budget de recherche en millisecondes. Par défaut : préférence de la page.'}},['colonnes','lignes'],false)
];
