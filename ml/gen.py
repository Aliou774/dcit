"""Génère un corpus synthétique de documents d'homologation (FR/EN, mises en page variées, bruit)
avec la valeur attendue de chaque rubrique. Usage : python3 gen.py N seed out.jsonl [train|test]"""
import json, random, sys

# ---- vocabulaire des libellés : (train, test). Le jeu « test » contient des formulations JAMAIS vues à l'entraînement.
LABELS = {
 'designation': (['designation', 'désignation', 'equipment type', 'type of equipment', 'nature de l\'équipement', 'description', 'product description', 'equipment', 'équipement', 'product name', 'nature of equipment', 'type d\'équipement'],
                 ['product type', 'désignation de l\'appareil', 'equipment description', 'objet de la demande']),
 'marque': (['marque', 'brand', 'trade mark', 'trademark', 'make', 'marque commerciale', 'brand name', 'nom commercial'],
            ['commercial brand', 'marque de l\'équipement', 'trade name']),
 'modele': (['modèle', 'modele', 'model', 'model number', 'model name', 'type', 'référence', 'reference', 'type / modèle', 'model no.', 'part number', 'modèle / référence', 'product code'],
            ['model designation', 'référence commerciale', 'type reference', 'model ref.']),
 'constructeur': (['constructeur', 'fabricant', 'manufacturer', 'manufactured by', 'fabriqué par', 'produced by', 'oem', 'manufacturer name', 'nom du fabricant', 'made by'],
                  ['equipment manufacturer', 'société fabricante', 'issued to manufacturer']),
 'paysConstructeur': (['pays', 'country', 'pays d\'origine', 'country of origin', 'made in', 'pays du constructeur', 'pays de fabrication', 'origin'],
                      ['country of manufacture', 'fabriqué en', 'manufacturer country']),
 'espacement': (['espacement des canaux', 'channel spacing', 'channel separation', 'espacement canal', 'channel bandwidth', 'largeur de canal', 'canal', 'channel width', 'espacement'],
                ['spacing between channels', 'largeur du canal', 'channel raster']),
 'modulation': (['modulation', 'modulation type', 'type de modulation', 'waveform', 'modulation scheme', 'formes d\'onde', 'classe d\'émission', 'emission class', 'modulations supportées', 'modulation mode'],
                ['supported modulation', 'mode de modulation', 'signal type']),
 'typeAntenne': (['type d\'antenne', 'antenna type', 'antenne', 'antenna', 'type antenne', 'antenna model', 'antenne utilisée'],
                 ['antenna kind', 'antenne associée', 'radiating element']),
 'gainAntenne': (['gain', 'gain d\'antenne', 'antenna gain', 'gain de l\'antenne', 'gain (dbi)', 'antenna gain (dbi)', 'gain antenne'],
                 ['gain of the antenna', 'gain en dbi', 'directivity gain']),
 'puissance': (['puissance', 'puissance d\'émission', 'output power', 'rf power', 'transmit power', 'puissance maximale', 'rf output power', 'tx power', 'puissance de sortie', 'puissance rf', 'max. power', 'power output', 'puissance isotrope rayonnée', 'eirp'],
               ['maximum transmitter power', 'puissance émise', 'rated rf output', 'puissance max émission']),
 'numeroAgrement': (['n° d\'agrément', 'numéro d\'agrément', 'agrément n°', 'approval number', 'certificate number', 'n° agrément', 'approval no.', 'agreement number', 'référence agrément', 'n° homologation', 'numéro d\'homologation', 'type approval no.', 'référence de l\'agrément'],
                     ['agrément référence', 'approval ref.', 'authorisation number', 'numéro de la décision']),
 'dateDemande': (['date de la demande', 'date de demande', 'date', 'application date', 'date of application', 'fait à dakar le', 'dakar, le', 'date de dépôt', 'submitted on', 'date de soumission'],
                 ['demande en date du', 'date d\'introduction', 'filing date']),
 'demandeur.nom': (['nom', 'nom et prénom', 'nom du demandeur', 'applicant name', 'name', 'représentant', 'contact', 'nom du signataire', 'responsable', 'full name', 'prénom et nom'],
                   ['nom du contact', 'applicant representative', 'personne à contacter']),
 'demandeur.fonction': (['fonction', 'titre', 'position', 'job title', 'qualité', 'poste', 'role', 'title'],
                        ['fonction occupée', 'job position', 'qualité du signataire']),
 'demandeur.societe': (['société', 'societe', 'raison sociale', 'company', 'entreprise', 'applicant', 'demandeur', 'organisation', 'nom de la société', 'company name', 'structure'],
                       ['société demandeuse', 'applicant company', 'dénomination sociale']),
 'demandeur.adresse': (['adresse', 'address', 'adresse postale', 'siège social', 'business address', 'adresse de la société', 'postal address', 'localisation'],
                       ['adresse du siège', 'registered address', 'adresse du demandeur']),
 'demandeur.email': (['email', 'e-mail', 'courriel', 'mail', 'adresse email', 'adresse électronique', 'email address', 'courrier électronique'],
                     ['adresse mail', 'electronic mail', 'e-mail du contact']),
 'demandeur.telephone': (['téléphone', 'telephone', 'tel', 'tél', 'phone', 'mobile', 'n° de téléphone', 'phone number', 'contact phone', 'tél.', 'portable'],
                         ['numéro de contact', 'tel. no.', 'ligne directe']),
}
import unicodedata
def _noacc(x): return ''.join(c for c in unicodedata.normalize('NFD', x) if unicodedata.category(c) != 'Mn')
# (libellés, générateur de valeur cohérent) : les valeurs « hors sujet » ressemblent à de vraies valeurs de leur libellé
_D = lambda r: date(r)
NONE_GROUPS = [
 (['poids', 'weight'], lambda r: f'{r.randint(1,40)} kg'),
 (['dimensions', 'size'], lambda r: f'{r.randint(100,600)} × {r.randint(40,300)} × {r.randint(40,300)} mm'),
 (['tension d\'alimentation', 'supply voltage', 'alimentation'], lambda r: f'{r.choice([12,24,48,110,230])} V'),
 (['température de fonctionnement', 'operating temperature'], lambda r: f'{r.randint(-40,0)} °C à +{r.randint(40,70)} °C'),
 (['humidité', 'humidity'], lambda r: f'{r.randint(5,95)} %'),
 (['numéro de série', 'serial number', 's/n'], lambda r: f'SN{r.randint(100000,999999)}'),
 (['revision', 'révision', 'version'], lambda r: f'v{r.randint(1,9)}.{r.randint(0,9)}'),
 (['page', 'quantité', 'quantity', 'ports'], lambda r: str(r.randint(1, 200))),
 (['référence du dossier', 'reference dossier', 'rapport n°', 'report no.'], lambda r: f'R-{r.randint(1000,9999)}'),
 (['consommation', 'power consumption'], lambda r: f'{r.randint(50, 500)} W'),
 (['mtbf'], lambda r: f'{r.randint(10000, 900000)} h'),
 (['indice de protection', 'ip rating'], lambda r: f'IP{r.randint(20,68)}'),
 (['prix', 'price'], lambda r: f'{r.randint(100,9000)} €'),
 (['objet', 'subject', 'statut', 'status'], lambda r: r.choice(['En cours', 'Valide', 'Demande d\'homologation', 'Approved', 'Pending'])),
 (['validité', 'valid until', 'date d\'expiration', 'expiry date', 'date d\'émission', 'issue date', 'date du rapport'], _D),
 (['organisme notifié', 'notified body', 'laboratoire', 'test laboratory', 'distributeur', 'distributor'], lambda r: r.choice(['Test Lab SA', 'TÜV Rheinland', 'Eurofins', 'Bureau Veritas', 'SGS', 'Intertek', 'CETECOM'])),
 (['sensibilité', 'sensitivity', 'incertitude', 'uncertainty'], lambda r: f'{r.randint(-130,-90)} dBm'),
 (['impédance', 'impedance'], lambda r: '50 Ω'),
 (['connecteur', 'connector', 'interfaces'], lambda r: r.choice(['N-type femelle', 'Ethernet, RS232, USB', 'SMA', 'BNC', 'RJ45'])),
 (['garantie', 'warranty'], lambda r: f'{r.randint(1,5)} ans'),
 (['plage de fréquences', 'frequency range', 'bande de fréquences', 'frequency band', 'fréquence centrale', 'center frequency'], lambda r: r.choice([f'{r.randint(100, 960)} MHz', f'{r.randint(100, 900)} MHz à {r.randint(901, 6000)} MHz', f'{r.randint(1,6)}.{r.randint(1,9)} GHz'])),
 (['stabilité en fréquence', 'frequency stability'], lambda r: f'± {r.randint(1,5)} ppm'),
 (['norme', 'standard', 'normes appliquées', 'applied standards'], lambda r: r.choice(['EN 300 676 V1.2.1', 'ETSI EN 301 489-1', 'EN 60950-1', 'EN 62368-1', 'FCC Part 15', 'ICAO Annex 10'])),
 (['service'], lambda r: r.choice(['Mobile aéronautique', 'Fixe', 'Maritime', 'Radiodiffusion'])),
]
def none_item(r):
    labs, fn = r.choice(NONE_GROUPS)
    return r.choice(labs), fn(r)

BRANDS = ['Park Air', 'Huawei', 'Ericsson', 'Nokia', 'Motorola', 'Kenwood', 'Icom', 'Cisco', 'ZTE', 'Samsung', 'Thales', 'Rohde & Schwarz', 'Harris', 'Hytera', 'Sepura', 'Cambium', 'Ubiquiti', 'Mikrotik', 'Tait', 'Yaesu', 'Garmin', 'Sailor', 'Inmarsat', 'Iridium', 'Airbus', 'Selex', 'Frequentis', 'Skyline', 'Teltronic', 'Siemens', 'TP-Link', 'Alcatel', 'Aviat', 'Ceragon', 'SIAE', 'Radwin', 'Comtech', 'Hughes']
SYL = ['ra','ven','tek','nor','sat','lin','dex','tron','ark','vol','zen','mar','col','tel','por','kil','fan','sun','gal','ner']
def brand(r):
    if r.random() < .6: return r.choice(BRANDS)
    s = ''.join(r.choice(SYL) for _ in range(r.randint(2, 3))).capitalize()
    return s + r.choice(['', ' Systems', ' Wireless', ' Networks', ' Telecom'])
def model(r):
    k = r.random()
    if k < .25: return f'{r.choice("ABCDEFGHKLMNPRSTUVXZ")}{r.randint(1, 99)}'
    if k < .5: return f'{"".join(r.choice("ABCDEFGHKLMNPRSTUVXZ") for _ in range(r.randint(2,3)))}-{r.randint(100, 9999)}'
    if k < .7: return f'{r.choice(["RX","TX","TRX","DR","MX","FX","AP","BS"])}{r.randint(10, 999)}{r.choice(["","A","B","-E","i"])}'
    if k < .85: return f'{r.choice(["T","X","V","Z"])}{r.randint(1,9)}-{r.choice(["RV","TV","TRV","LS","HD"])}'
    return f'{r.choice(["Sapphire","Falcon","Orion","Atlas","Vega","Titan","Mistral"])} {r.randint(1, 9)}00'
COMPANY_SUF = ['Ltd', 'Limited', 'SA', 'SARL', 'GmbH', 'Inc.', 'Corp.', 'S.A.S', 'Technologies Co., Ltd', 'Systems Limited', 'International']
def company(r, b=None):
    b = b or brand(r)
    return f'{b} {r.choice(COMPANY_SUF)}'
LOCAL_CO = ['AFRICA GLOBAL LOGISTICS', 'Sénégal Télécom Services', 'Teranga Networks SARL', 'Sahel Radio SA', 'Dakar Aviation Services', 'Baobab Communications', 'West Africa Telecom Distribution', 'Atlantique Électronique SARL', 'Kayor Systems', 'Sonatel Partners']
def local_company(r): return r.choice(LOCAL_CO) if r.random() < .6 else r.choice(['Sen','Tera','Dak','Sahel','Casa','Oumar','Gorée']) + r.choice([' Tech',' Services',' Trading',' Group']) + ' ' + r.choice(['SARL','SA','SUARL'])
COUNTRIES = ['Royaume-Uni', 'United Kingdom', 'Chine', 'China', 'France', 'Allemagne', 'Germany', 'Suède', 'Sweden', 'États-Unis', 'USA', 'Japon', 'Japan', 'Finlande', 'Corée du Sud', 'Italie', 'Norvège', 'Israël', 'Canada', 'Inde']
FIRST = ['Mamadou','Awa','Ibrahima','Fatou','Cheikh','Aminata','Ousmane','Khady','Moussa','Seynabou','Jean','Marie','Pierre','Sophie','John','David','Sarah','Michael','Li','Wei','Hans','Anna','Paul','Rokhaya','Abdoulaye']
LAST = ['Diop','Ndiaye','Fall','Sow','Ba','Sarr','Gueye','Faye','Sy','Diallo','Martin','Dubois','Smith','Johnson','Müller','Chen','Wang','Brown','Wilson','Lefebvre','Cissé','Mbaye','Thiam']
def person(r): return f'{r.choice(FIRST)} {r.choice(LAST)}' if r.random() < .6 else f'{r.choice(["M.","Mme","Mr","Dr"])} {r.choice(FIRST)} {r.choice(LAST).upper()}'
FUNCS = ['Directeur Général', 'Directeur technique', 'Responsable conformité', 'Chef de projet', 'Ingénieur radio', 'Gérant', 'Managing Director', 'Compliance Manager', 'Technical Director', 'Project Manager', 'Responsable réglementaire', 'Country Manager']
CITIES = ['Dakar', 'Thiès', 'Saint-Louis', 'Mbour', 'Pikine', 'Rufisque', 'Kaolack', 'Ziguinchor']
def address(r): return r.choice([f'{r.randint(1, 120)} avenue {r.choice(["Cheikh Anta Diop","Léopold Sédar Senghor","Lamine Guèye","Bourguiba","Malick Sy"])}, {r.choice(CITIES)}', f'Immeuble {r.choice(["Les Almadies","Fahd","Atlantic","Sahel"])}, {r.randint(1,9)}e étage, {r.choice(CITIES)}', f'BP {r.randint(100, 9999)} {r.choice(CITIES)}, Sénégal', f'Lot {r.randint(1, 80)} Zone {r.choice(["B","C","Industrielle"])}, {r.choice(CITIES)}'])
def phone(r): return r.choice([f'+221 {r.choice([33,77,78,76,70])} {r.randint(100,999)} {r.randint(10,99)} {r.randint(10,99)}', f'+221{r.choice([77,78,76])}{r.randint(1000000,9999999)}', f'{r.choice([33,77,78])} {r.randint(100,999)} {r.randint(10,99)} {r.randint(10,99)}', f'+44 {r.randint(1000,9999)} {r.randint(100000,999999)}'])
def email(r, co): d = ''.join(c for c in _noacc(co.lower()) if c.isalnum())[:12] or 'mail'; return f'{r.choice(["contact","info","m.diop","a.sow","admin","compliance"])}@{d}.{r.choice(["com","sn","net","org"])}'
def power(r):
    k = r.random(); w = r.choice([0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200])
    if k < .3: return f'{r.randint(20, 53)} dBm'
    if k < .5: return f'{w} W'
    if k < .65: return f'{w} Watts'
    if k < .8: return f'{r.randint(30,50)} dBm ({w} W)'
    if k < .9: return f'+{r.randint(20,46)} dBm'
    return f'{r.randint(1,40)} W / {r.randint(30,46)} dBm'
SPACINGS = ['25 kHz', '8,33 kHz', '8.33 kHz/25 kHz', '12,5 kHz', '8.33 / 25 kHz', '25 kHz, 12.5 kHz', '8,33 kHz et 25 kHz', '5 MHz', '10 MHz', '20 MHz', '3.5 MHz / 7 MHz', '14 MHz', '28 MHz', '1.25 MHz']
MODS = ['AM', 'DSB-AM', 'A3E', 'GMSK', 'OFDM', 'QPSK', '16QAM', '64-QAM', 'FM', 'F3E', 'D8PSK', 'AM-Voice, VDL-M2, ACARS', 'DSB-AM / VDL Mode 2', 'QPSK, 16QAM, 64QAM', 'GFSK', 'π/4 DQPSK', '4FSK', 'OFDMA', 'AM voix et données']
ANT = ['Omnidirectionnelle', 'Omnidirectional', 'Yagi', 'Panneau sectoriel', 'Sector panel', 'Parabolique', 'Parabolic dish', 'Colinéaire', 'Fouet quart d\'onde', 'Dipôle', 'Patch', 'Directive 120°', 'Directional', 'Antenne omnidirectionnelle 6 dBi', 'Log-périodique', 'Cornet', 'Helicoidal']
def gain(r): return r.choice([f'{r.randint(1, 30)} dBi', f'{r.randint(2, 18)},{r.randint(0,9)} dBi', f'{r.randint(2, 20)} dB', f'{r.randint(1,9)}/{r.randint(5,15)} dBi', f'{r.randint(2, 24)} dBd'])
def designation(r): return r.choice(['Émetteur-récepteur VHF aéronautique', 'Équipement radio sol-air pour le contrôle du trafic aérien', 'VHF Software Defined Radio', 'Radio mobile numérique', 'Point d\'accès WiFi', 'Station de base LTE', 'Liaison hertzienne point à point', 'Terminal satellite', 'Routeur sans fil', 'Walkie-talkie professionnel', 'Radio UHF portable', 'Récepteur VHF', 'Émetteur FM 1 kW', 'Antenne sectorielle', 'Modem radio', 'Radio HF', 'Wireless access point', 'Base station', 'Point-to-point microwave link', 'Balise de détresse'])
def agrement(r): return r.choice([f'{r.randint(1000, 999999):06d}/AG/ER', f'{r.randint(1,9999):04d}/ARTP/DG/{r.randint(2019,2026)}', f'AG-{r.randint(2019,2026)}-{r.randint(1,9999):04d}', f'ARTP/HOM/{r.randint(2019,2026)}/{r.randint(1,999):03d}', f'{r.randint(100,9999)}/AG/DCIT'])
MONTHS_FR = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre']
MONTHS_EN = ['January','February','March','April','May','June','July','August','September','October','November','December']
def date(r):
    d, m, y = r.randint(1, 28), r.randint(1, 12), r.randint(2018, 2026)
    return r.choice([f'{d:02d}/{m:02d}/{y}', f'{d} {MONTHS_FR[m-1]} {y}', f'{MONTHS_EN[m-1]} {d}, {y}', f'{y}-{m:02d}-{d:02d}', f'{d:02d}.{m:02d}.{y}', f'{d:02d}-{m:02d}-{y}', f'{d}{"er" if d==1 else ""} {MONTHS_FR[m-1]} {y}'])

_OLD = lambda r, lab: r.choice([f'{r.randint(1,40)} kg', f'{r.randint(100,600)} × {r.randint(40,300)} × {r.randint(40,300)} mm', f'{r.choice([12,24,48,110,230])} V', f'{r.randint(-40,0)} °C à +{r.randint(40,70)} °C', f'{r.randint(5,95)} %', f'SN{r.randint(100000,999999)}', f'v{r.randint(1,9)}.{r.randint(0,9)}', f'{r.randint(1,200)}', f'{r.randint(50, 500)} W', f'{r.randint(10000, 900000)} h', f'IP{r.randint(20,68)}', f'{r.randint(100,9000)} €', 'En cours', 'Valide', date(r), f'{r.randint(100, 960)} MHz', f'{r.randint(100, 900)} MHz à {r.randint(901, 6000)} MHz', f'{r.randint(-130,-90)} dBm', '50 Ω', 'N-type femelle', f'{r.randint(1,5)} ans', 'EN 300 676 V1.2.1', 'ETSI EN 301 489-1', 'Test Lab SA', f'R-{r.randint(1000,9999)}', 'Ethernet, RS232, USB'])
PROSE = ['The equipment is designed for use in professional environments and complies with the applicable requirements.', 'Cet équipement est destiné à un usage professionnel et respecte les exigences applicables.', 'Le présent document est établi à la demande de l\'intéressé pour servir et valoir ce que de droit.', 'All specifications are subject to change without notice.', 'Toutes les caractéristiques peuvent être modifiées sans préavis.', 'Ce rapport ne peut être reproduit que dans son intégralité.', 'Veuillez agréer, Monsieur le Directeur, l\'expression de nos salutations distinguées.', 'Features include remote monitoring, secure configuration and low power consumption.', 'Le matériel a été testé dans nos laboratoires conformément aux procédures en vigueur.', 'See section 4 for the detailed description of the interfaces.', 'Page 3 of 12', 'Confidential — for ARTP use only', 'Copyright 2023 All rights reserved', 'Introduction', 'Summary of Benefits', 'Annexe 01', 'Description du matériel', 'Conformité', 'Technical specifications', 'Caractéristiques techniques', 'Informations sur le demandeur', 'Applicant information']
HEAD_APPL = ['Informations sur le demandeur', 'Demandeur', 'Applicant', 'Applicant information', 'Identification du demandeur', 'Coordonnées du demandeur', 'Contact']
HEAD_EQ = ['Identification de l\'équipement', 'Equipment identification', 'Caractéristiques techniques', 'Technical specifications', 'Description du matériel', 'Données du constructeur', 'Fiche technique', 'Radio characteristics']

import os
_NZ = [l for l in open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'noise.txt'), encoding='utf8').read().split('\n') if l.strip()] if os.path.exists(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'noise.txt')) else []
def noise_block(r):
    """Texte réel (prose, tableaux, colonnes) sans aucune rubrique : exemples négatifs."""
    out = []
    for _ in range(r.randint(3, 14)):
        a = r.choice(_NZ).strip()
        k = r.random()
        if k < .35: out.append(' ' * r.randint(0, 40) + a)
        elif k < .7: out.append(a[:r.randint(25, 70)] + ' ' * r.randint(2, 14) + r.choice(_NZ).strip()[:r.randint(20, 60)])
        else: out.append(a[:r.randint(8, 30)] + ' : ' + r.choice(_NZ).strip()[:r.randint(10, 60)])
    return '\n'.join(out)

def pad(label, value, r, width):
    return label + ' ' * max(2, width - len(label)) + value

def render(fields, r, test):
    """fields: liste (clé, libellé, valeur) -> lignes d'un document."""
    style = r.choice(['colon', 'colon2', 'table', 'pipe', 'below', 'mixed'])
    lines, w = [], r.randint(24, 46)
    def put(label, value, st):
        lab = label.capitalize() if r.random() < .5 else label
        x = r.random()
        if x < .10: lab = f'{r.randint(1,9)}.{r.randint(1,9)} {lab}'
        elif x < .17: lab = f'{lab} ({r.choice(["optionnel","obligatoire","required","*"])})'
        elif x < .22: lab = lab.upper()
        elif x < .27: lab = f'{r.choice(["Le","La","The","Du","Le/la"])} {lab}'
        if st == 'colon': lines.append(f'{lab} : {value}' if r.random() < .8 else f'{lab}: {value}')
        elif st == 'colon2': lines.append(f'{lab}   :   {value}')
        elif st == 'table': lines.append(pad(lab, value, r, w))
        elif st == 'pipe': lines.append(f'{lab} | {value} |')
        else: lines.extend([f'{lab} :' if r.random() < .6 else lab, value])
    if r.random() < .6: lines.append(r.choice(PROSE))
    groups = [('eq', [f for f in fields if not f[0].startswith('demandeur')]), ('ap', [f for f in fields if f[0].startswith('demandeur')])]
    r.shuffle(groups)
    for g, fs in groups:
        if not fs: continue
        if r.random() < .8: lines.append(r.choice(HEAD_EQ if g == 'eq' else HEAD_APPL))
        items = [('f', f) for f in fs] + [('n', None) for _ in range(r.randint(3, 10 if g == 'eq' else 4))]
        r.shuffle(items)
        for kind, f in items:
            st = r.choice(['colon', 'table', 'below', 'pipe']) if style == 'mixed' else style
            if kind == 'f': put(f[1], f[2], st)
            else:
                lab, val = none_item(r); put(lab, val, st)
            if r.random() < .15: lines.append(r.choice(PROSE))
            if _NZ and r.random() < .25: lines.append(noise_block(r))
        lines.append('')
    return '\n'.join(lines)

def make_doc(r, test):
    b = brand(r); co = company(r, b if r.random() < .7 else None); ap = local_company(r)
    vals = {'designation': designation(r), 'marque': b, 'modele': model(r), 'constructeur': co, 'paysConstructeur': r.choice(COUNTRIES),
            'espacement': r.choice(SPACINGS), 'modulation': r.choice(MODS), 'typeAntenne': r.choice(ANT), 'gainAntenne': gain(r), 'puissance': power(r),
            'numeroAgrement': agrement(r), 'dateDemande': date(r), 'demandeur.nom': person(r), 'demandeur.fonction': r.choice(FUNCS),
            'demandeur.societe': ap, 'demandeur.adresse': address(r), 'demandeur.email': email(r, ap), 'demandeur.telephone': phone(r)}
    keys = [k for k in vals if r.random() < .8]
    fields = [(k, r.choice(LABELS[k][1] if test else LABELS[k][0]), vals[k]) for k in keys]
    r.shuffle(fields)
    return render(fields, r, test), {k: vals[k] for k in keys}

if __name__ == '__main__':
    n, seed, out, split = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3], sys.argv[4]
    r = random.Random(seed)
    with open(out, 'w') as f:
        for i in range(n):
            text, gold = make_doc(r, split == 'test')
            f.write(json.dumps({'id': i, 'text': text, 'gold': gold}, ensure_ascii=False) + '\n')
