<div align="center">

# EASYMAIL

### Your inbox. Simplified.

Een slimme e-mailomgeving die berichten automatisch sorteert
en het beheren van je inbox eenvoudiger maakt.

![Version](https://img.shields.io/badge/Version-6.0-blue?style=flat-square)
![Status](https://img.shields.io/badge/Status-Demo-success?style=flat-square)
![Platform](https://img.shields.io/badge/Platform-Web-blue?style=flat-square)

[**Website**](https://nolanjayw-lang.github.io/Clavis/) ·
[**Live Demo**](https://script.google.com/a/macros/fiorettileerling.nl/s/AKfycbxm4GWDQ_tTXKGkVh2WrCcytojZV_wRqTdDj1RgimdE0h4Qi3UY2QLiMU2Ws5wP77-Mrw/exec) ·
[**Download**](https://api.github.com/repos/nolanjayw-lang/Clavis/zipball) ·
[**Issues**](https://github.com/nolanjayw-lang/Clavis/issues)

---

| Demo-mails | Filterregels | Testgevallen |
| :---: | :---: | :---: |
| **100** | **320** | **127** |

</div>

## Over EASYMAIL

EASYMAIL is een slimme webapplicatie die e-mails automatisch
analyseert en sorteert op basis van afzender, onderwerp en inhoud.

Het project is ontwikkeld voor Informatica aan het Fioretti College.

Onze opdrachtgever, Liesbeth van Rijswijk, wil overzichtelijk
kunnen mailen en meerdere berichten tegelijkertijd kunnen beheren.
EASYMAIL is ontwikkeld om dit mogelijk te maken.

## Features

| Functionaliteit | Beschrijving |
|---|---|
| Smart Sorter | Automatische sortering met gewogen filterregels. |
| Smart Learning | Verbetering van de sortering op basis van correcties. |
| Priority Inbox | Belangrijke berichten sneller terugvinden. |
| Favorites & Snooze | Berichten bewaren of uitstellen. |
| Advanced Search | Gericht zoeken en groeperen. |
| Bulk Actions | Meerdere berichten tegelijkertijd beheren. |
| Automations | Eigen filterregels en automatiseringen maken. |
| Compose & Reply | Fictieve e-mails schrijven en beantwoorden. |
| Quality Testing | Sorteernauwkeurigheid en snelheid testen. |

## Quick Start

Je kunt EASYMAIL direct gebruiken zonder iets te installeren.

1. Open de [EASYMAIL-website](https://nolanjayw-lang.github.io/Clavis/).
2. Open de live demo.
3. Meld je indien nodig aan met je schoolaccount.
4. Bekijk, sorteer en beheer de fictieve e-mails.
5. Gebruik **Kwaliteitsproef** om de sortering te testen.

## Download & Installation

### Download via de website

1. Ga naar de [officiële website](https://nolanjayw-lang.github.io/Clavis/).
2. Download het project als ZIP-bestand.
3. Pak het ZIP-bestand uit.
4. Open de projectmap in Visual Studio Code.

Je kunt het project ook downloaden via GitHub:
**Code → Download ZIP**.

### Download via Git

Installeer eerst [Git](https://git-scm.com/downloads)
en [Visual Studio Code](https://code.visualstudio.com/).

Voer vervolgens deze commando's uit:

```bash
git clone https://github.com/nolanjayw-lang/Clavis.git
cd Clavis
code .
```

Je kunt nu de broncode bekijken en aanpassen.

### Eigen versie uitvoeren

De landingspagina kan rechtstreeks in een browser
of via de Live Server-extensie worden geopend.

Voor de volledige applicatie:

1. Maak een eigen Google Apps Script-project.
2. Voeg de benodigde bronbestanden toe.
3. Koppel een Google Sheets-database.
4. Controleer de instellingen en benodigde tabbladen.
5. Publiceer het project via **Deploy → New deployment → Web app**.

> [!IMPORTANT]
> De volledige applicatie vereist een werkende backend
> en correct ingestelde Google Sheets-database.

## Technology Stack

![HTML](https://img.shields.io/badge/HTML5-E34F26?style=flat-square&logo=html5&logoColor=white)
![CSS](https://img.shields.io/badge/CSS3-1572B6?style=flat-square&logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=black)
![Google](https://img.shields.io/badge/Google%20Apps%20Script-4285F4?style=flat-square&logo=google&logoColor=white)
![Sheets](https://img.shields.io/badge/Google%20Sheets-34A853?style=flat-square&logo=googlesheets&logoColor=white)

```mermaid
flowchart LR
    A[Gebruiker] --> B[Frontend]
    B <--> C[Google Apps Script]
    C <--> D[Google Sheets]
    C <--> E[Smart Sorter]
```

EASYMAIL gebruikt gewogen filterregels in plaats van
alleen vaste zoekwoorden. Hierdoor kan de sorteerder
beter rekening houden met de context van een bericht.

## Testing & Quality

De sorteerder wordt getest met 127 testgevallen.
Met de functie `testSorter` kan de sorteerlogica
zonder frontend worden getest.

De kwaliteitsproeven richten zich op:

- Correcte categorisatie.
- Moeilijke en dubbelzinnige e-mails.
- Snelheid en betrouwbaarheid.
- Het voorkomen van nieuwe fouten na updates.

## Contributing

Wil je bijdragen aan EASYMAIL? Maak een nieuwe branch,
pas de code aan en test je wijzigingen.

```bash
git switch -c feature/verbetering
git add .
git commit -m "feat: improve EASYMAIL"
git push -u origin feature/verbetering
```

Maak vervolgens een Pull Request op GitHub.
Hiervoor zijn de juiste repositoryrechten nodig.

Kleine wijzigingen kunnen ook rechtstreeks via
de GitHub-editor worden uitgevoerd.

## Privacy & Security

- Alle demo-mails zijn fictief.
- Er worden geen echte e-mails verstuurd.
- Er worden geen logins geregistreerd.
- De demo verwerkt geen persoonlijke Gmail-inbox.

## Business Model

EASYMAIL onderzoekt een freemium-verdienmodel.

| Abonnement | Voorgestelde prijs |
|---|---:|
| Free | Gratis |
| Premium | €4,99 per maand |

Premium zou uitgebreidere automatiseringen en
persoonlijke instellingen kunnen aanbieden.
De betalingsbereidheid moet nog worden onderzocht.

## Team

| Naam | Rol | GitHub |
|---|---|---|
| Nolan-Jay | Manager | [Nolanjayw-lang](https://github.com/nolanjayw-lang) |
| Jack | Chef-product | [Flagguessr](https://github.com/Flagguessr) |
| Nando | Chef-kwaliteit | [NandoH252](https://github.com/NandoH252) |
| Joppe | Chef-marketing | [Joppeusing](https://github.com/Joppeusing) |

<div align="center">

<a href="https://github.com/nolanjayw-lang"><img src="https://github.com/nolanjayw-lang.png" width="65"></a>
<a href="https://github.com/Flagguessr"><img src="https://github.com/Flagguessr.png" width="65"></a>
<a href="https://github.com/NandoH252"><img src="https://github.com/NandoH252.png" width="65"></a>
<a href="https://github.com/Joppeusing"><img src="https://github.com/Joppeusing.png" width="65"></a>

</div>

## Project Management

| Fase | Beschrijving | Issue |
|---|---|---|
| D | Klantvraag en ontwerp | [#9](https://github.com/nolanjayw-lang/Clavis/issues/9) |
| E | Bouw en eerste tests | [#10](https://github.com/nolanjayw-lang/Clavis/issues/10) |
| I | Verbetering en hertests | [#12](https://github.com/nolanjayw-lang/Clavis/issues/12) |
| M | Uitleg en samenwerking | [#13](https://github.com/nolanjayw-lang/Clavis/issues/13) |

## Versions

- [Eerste versie (F)](https://script.google.com/a/macros/fiorettileerling.nl/s/AKfycbx6Uhyj2LXFbycmlrcGZMwyuf7mihbZ10EGe6NZNbsKju_LYEXZ67cMUHTFSdQzhZjDTQ/exec)
- [Verbeterde versie (I)](https://script.google.com/a/macros/fiorettileerling.nl/s/AKfycbxm4GWDQ_tTXKGkVh2WrCcytojZV_wRqTdDj1RgimdE0h4Qi3UY2QLiMU2Ws5wP77-Mrw/exec)
- [Laatste broncode](https://github.com/nolanjayw-lang/Clavis)

---

<div align="center">

**EASYMAIL — Your inbox. Simplified.**

Built by Team EASYMAIL · Fioretti College · 2026

[Website](https://nolanjayw-lang.github.io/Clavis/) ·
[GitHub](https://github.com/nolanjayw-lang/Clavis) ·
[Download](https://api.github.com/repos/nolanjayw-lang/Clavis/zipball)

</div>
