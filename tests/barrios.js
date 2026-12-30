// Pares de puntos conocidos [lon, lat] para probar rutas entre barrios.
export const SITIOS = {
  "Pl. Catalunya": [2.1700, 41.3870], "Sagrada Família": [2.1744, 41.4036], "Sants Estació": [2.1404, 41.3791],
  "Camp Nou": [2.1228, 41.3809], "Pl. Lesseps": [2.1497, 41.4063], "Pl. del Sol (Gràcia)": [2.1566, 41.4014],
  "Barceloneta": [2.1895, 41.3800], "Fòrum": [2.2210, 41.4110], "Poblenou": [2.2010, 41.4000],
  "Sant Andreu": [2.1895, 41.4355], "Nou Barris (Via Júlia)": [2.1790, 41.4420], "Horta": [2.1605, 41.4300],
  "El Carmel": [2.1545, 41.4235], "Sarrià": [2.1215, 41.3990], "Pedralbes": [2.1120, 41.3930],
  "Zona Franca": [2.1370, 41.3560], "Poble-sec": [2.1630, 41.3735], "Montjuïc (Fundació Miró)": [2.1600, 41.3686],
  "Hospital Clínic": [2.1523, 41.3890], "La Sagrera": [2.1870, 41.4220], "Bon Pastor": [2.2050, 41.4360],
  "Gòtic (Sant Jaume)": [2.1769, 41.3827], "Vallcarca": [2.1440, 41.4130], "Marina": [2.1860, 41.3950],
  "Trinitat Vella": [2.1920, 41.4505], "La Verneda": [2.2020, 41.4240],
  "L'Hospitalet": [2.1000, 41.3597], "Bellvitge": [2.1107, 41.3508], "Esplugues": [2.0881, 41.3767],
  "Cornellà": [2.0716, 41.3567], "Sant Joan Despí": [2.0573, 41.3676], "Sant Just": [2.0760, 41.3830],
  "Sant Feliu": [2.0455, 41.3815], "Sant Adrià": [2.2195, 41.4307], "Santa Coloma": [2.2085, 41.4515],
  "Badalona": [2.2475, 41.4503],
};
export const RUTAS = [
  ["Pl. Catalunya", "Sagrada Família"], ["Sagrada Família", "Pl. Catalunya"], ["Sants Estació", "Barceloneta"],
  ["Camp Nou", "Pl. Catalunya"], ["Pl. Lesseps", "Hospital Clínic"], ["Pl. del Sol (Gràcia)", "Poblenou"],
  ["Barceloneta", "Fòrum"], ["Fòrum", "Sant Andreu"], ["Nou Barris (Via Júlia)", "Pl. Catalunya"],
  ["Horta", "El Carmel"], ["El Carmel", "Pl. del Sol (Gràcia)"], ["Sarrià", "Pedralbes"], ["Pedralbes", "Sants Estació"],
  ["Zona Franca", "Pl. Catalunya"], ["Poble-sec", "Montjuïc (Fundació Miró)"], ["Montjuïc (Fundació Miró)", "Sants Estació"],
  ["La Sagrera", "Bon Pastor"], ["Gòtic (Sant Jaume)", "Marina"], ["Marina", "Gòtic (Sant Jaume)"],
  ["Vallcarca", "Sarrià"], ["Trinitat Vella", "La Verneda"], ["La Verneda", "Sagrada Família"],
  ["Sant Andreu", "Horta"], ["Hospital Clínic", "Zona Franca"], ["Bon Pastor", "Camp Nou"], ["Poblenou", "Nou Barris (Via Júlia)"],
  ["Pl. Catalunya", "L'Hospitalet"], ["Bellvitge", "Sants Estació"], ["Camp Nou", "Esplugues"], ["Esplugues", "Cornellà"],
  ["Cornellà", "L'Hospitalet"], ["Sant Joan Despí", "Cornellà"], ["Sant Just", "Sarrià"], ["Sant Feliu", "Sant Just"],
  ["Fòrum", "Sant Adrià"], ["Sant Adrià", "Badalona"], ["Santa Coloma", "Sant Andreu"], ["Badalona", "Pl. Catalunya"],
];
