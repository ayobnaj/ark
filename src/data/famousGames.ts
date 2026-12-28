/**
 * @file src/data/famousGames.ts
 * Static offline game suggestion catalog plus `localStorage` helpers (`ga-custom-suggestions-v1`)
 * for user-added suggestions. Powers the Suggestions list and Dashboard strip without network calls.
 */
export interface FamousGameEntry {
  title: string;
  developer: string;
  releaseYear: number;
}

const CUSTOM_SUGGESTIONS_KEY = 'ga-custom-suggestions-v1';

export function loadCustomSuggestions(): FamousGameEntry[] {
  try {
    const raw = localStorage.getItem(CUSTOM_SUGGESTIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is FamousGameEntry =>
          item &&
          typeof item.title === 'string' &&
          item.title.trim().length > 0 &&
          typeof item.developer === 'string' &&
          typeof item.releaseYear === 'number' &&
          Number.isFinite(item.releaseYear)
      )
      .map((item) => ({
        title: item.title.trim(),
        developer: item.developer.trim(),
        releaseYear: Math.round(item.releaseYear),
      }));
  } catch {
    return [];
  }
}

export function saveCustomSuggestions(entries: FamousGameEntry[]): void {
  try {
    localStorage.setItem(CUSTOM_SUGGESTIONS_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors
  }
}

export const FAMOUS_GAMES: FamousGameEntry[] = [
  // 1 - 50
  { title: 'The Legend of Zelda: Ocarina of Time', developer: 'Nintendo EAD', releaseYear: 1998 },
  { title: 'The Legend of Zelda: Breath of the Wild', developer: 'Nintendo EPD', releaseYear: 2017 },
  { title: 'The Legend of Zelda: Tears of the Kingdom', developer: 'Nintendo EPD', releaseYear: 2023 },
  { title: 'The Legend of Zelda: A Link to the Past', developer: 'Nintendo EAD', releaseYear: 1991 },
  { title: "The Legend of Zelda: Majora's Mask", developer: 'Nintendo EAD', releaseYear: 2000 },
  { title: 'The Legend of Zelda: The Wind Waker', developer: 'Nintendo EAD', releaseYear: 2002 },
  { title: 'Super Mario Bros.', developer: 'Nintendo R&D4', releaseYear: 1985 },
  { title: 'Super Mario Bros. 3', developer: 'Nintendo R&D4', releaseYear: 1988 },
  { title: 'Super Mario World', developer: 'Nintendo EAD', releaseYear: 1990 },
  { title: 'Super Mario 64', developer: 'Nintendo EAD', releaseYear: 1996 },
  { title: 'Super Mario Galaxy', developer: 'Nintendo EAD Tokyo', releaseYear: 2007 },
  { title: 'Super Mario Odyssey', developer: 'Nintendo EPD', releaseYear: 2017 },
  { title: 'Mario Kart 8 Deluxe', developer: 'Nintendo EPD', releaseYear: 2017 },
  { title: 'Super Smash Bros. Ultimate', developer: 'Bandai Namco Studios', releaseYear: 2018 },
  { title: 'Metroid Prime', developer: 'Retro Studios', releaseYear: 2002 },
  { title: 'Super Metroid', developer: 'Nintendo R&D1', releaseYear: 1994 },
  { title: 'Metroid Dread', developer: 'MercurySteam', releaseYear: 2021 },
  { title: 'Animal Crossing: New Horizons', developer: 'Nintendo EPD', releaseYear: 2020 },
  { title: 'Fire Emblem: Three Houses', developer: 'Intelligent Systems', releaseYear: 2019 },
  { title: 'Xenoblade Chronicles', developer: 'Monolith Soft', releaseYear: 2010 },
  { title: 'Pokémon Emerald', developer: 'Game Freak', releaseYear: 2004 },
  { title: 'Pokémon HeartGold', developer: 'Game Freak', releaseYear: 2009 },
  { title: 'EarthBound', developer: 'Ape Inc.', releaseYear: 1994 },
  { title: 'Elden Ring', developer: 'FromSoftware', releaseYear: 2022 },
  { title: 'Dark Souls', developer: 'FromSoftware', releaseYear: 2011 },
  { title: 'Dark Souls II', developer: 'FromSoftware', releaseYear: 2014 },
  { title: 'Dark Souls III', developer: 'FromSoftware', releaseYear: 2016 },
  { title: "Demon's Souls", developer: 'FromSoftware', releaseYear: 2009 },
  { title: 'Bloodborne', developer: 'FromSoftware', releaseYear: 2015 },
  { title: 'Sekiro: Shadows Die Twice', developer: 'FromSoftware', releaseYear: 2019 },
  { title: 'Armored Core VI: Fires of Rubicon', developer: 'FromSoftware', releaseYear: 2023 },
  { title: 'The Witcher 3: Wild Hunt', developer: 'CD Projekt Red', releaseYear: 2015 },
  { title: 'The Witcher 2: Assassins of Kings', developer: 'CD Projekt Red', releaseYear: 2011 },
  { title: 'Cyberpunk 2077', developer: 'CD Projekt Red', releaseYear: 2020 },
  { title: 'Red Dead Redemption', developer: 'Rockstar San Diego', releaseYear: 2010 },
  { title: 'Red Dead Redemption 2', developer: 'Rockstar Games', releaseYear: 2018 },
  { title: 'Grand Theft Auto III', developer: 'DMA Design', releaseYear: 2001 },
  { title: 'Grand Theft Auto: Vice City', developer: 'Rockstar North', releaseYear: 2002 },
  { title: 'Grand Theft Auto: San Andreas', developer: 'Rockstar North', releaseYear: 2004 },
  { title: 'Grand Theft Auto IV', developer: 'Rockstar North', releaseYear: 2008 },
  { title: 'Grand Theft Auto V', developer: 'Rockstar North', releaseYear: 2013 },
  { title: 'Max Payne', developer: 'Remedy Entertainment', releaseYear: 2001 },
  { title: 'Max Payne 2: The Fall of Max Payne', developer: 'Remedy Entertainment', releaseYear: 2003 },
  { title: 'Bully', developer: 'Rockstar Vancouver', releaseYear: 2006 },
  { title: 'L.A. Noire', developer: 'Team Bondi', releaseYear: 2011 },
  { title: 'Half-Life', developer: 'Valve', releaseYear: 1998 },
  { title: 'Half-Life 2', developer: 'Valve', releaseYear: 2004 },
  { title: 'Half-Life: Alyx', developer: 'Valve', releaseYear: 2020 },
  { title: 'Portal', developer: 'Valve', releaseYear: 2007 },
  { title: 'Portal 2', developer: 'Valve', releaseYear: 2011 },
  // 51 - 100
  { title: 'Left 4 Dead 2', developer: 'Valve', releaseYear: 2009 },
  { title: 'Counter-Strike 2', developer: 'Valve', releaseYear: 2023 },
  { title: 'Dota 2', developer: 'Valve', releaseYear: 2013 },
  { title: 'Team Fortress 2', developer: 'Valve', releaseYear: 2007 },
  { title: 'The Last of Us', developer: 'Naughty Dog', releaseYear: 2013 },
  { title: 'The Last of Us Part II', developer: 'Naughty Dog', releaseYear: 2020 },
  { title: 'Uncharted 2: Among Thieves', developer: 'Naughty Dog', releaseYear: 2009 },
  { title: "Uncharted 4: A Thief's End", developer: 'Naughty Dog', releaseYear: 2016 },
  { title: 'Crash Bandicoot 2: Cortex Strikes Back', developer: 'Naughty Dog', releaseYear: 1997 },
  { title: 'Jak and Daxter: The Precursor Legacy', developer: 'Naughty Dog', releaseYear: 2001 },
  { title: 'God of War', developer: 'Santa Monica Studio', releaseYear: 2018 },
  { title: 'God of War Ragnarök', developer: 'Santa Monica Studio', releaseYear: 2022 },
  { title: 'God of War II', developer: 'Santa Monica Studio', releaseYear: 2007 },
  { title: 'God of War III', developer: 'Santa Monica Studio', releaseYear: 2010 },
  { title: "Baldur's Gate 3", developer: 'Larian Studios', releaseYear: 2023 },
  { title: "Baldur's Gate II: Shadows of Amn", developer: 'BioWare', releaseYear: 2000 },
  { title: 'Divinity: Original Sin 2', developer: 'Larian Studios', releaseYear: 2017 },
  { title: 'Planescape: Torment', developer: 'Black Isle Studios', releaseYear: 1999 },
  { title: 'Disco Elysium', developer: 'ZA/UM', releaseYear: 2019 },
  { title: 'Pillars of Eternity', developer: 'Obsidian Entertainment', releaseYear: 2015 },
  { title: 'Minecraft', developer: 'Mojang Studios', releaseYear: 2011 },
  { title: 'Terraria', developer: 'Re-Logic', releaseYear: 2011 },
  { title: 'Stardew Valley', developer: 'ConcernedApe', releaseYear: 2016 },
  { title: 'Hollow Knight', developer: 'Team Cherry', releaseYear: 2017 },
  { title: 'Hades', developer: 'Supergiant Games', releaseYear: 2020 },
  { title: 'Bastion', developer: 'Supergiant Games', releaseYear: 2011 },
  { title: 'Transistor', developer: 'Supergiant Games', releaseYear: 2014 },
  { title: 'Celeste', developer: 'Maddy Makes Games', releaseYear: 2018 },
  { title: 'Outer Wilds', developer: 'Mobius Digital', releaseYear: 2019 },
  { title: 'Undertale', developer: 'Toby Fox', releaseYear: 2015 },
  { title: 'Cuphead', developer: 'Studio MDHR', releaseYear: 2017 },
  { title: 'Dead Cells', developer: 'Motion Twin', releaseYear: 2018 },
  { title: 'Slay the Spire', developer: 'Mega Crit', releaseYear: 2019 },
  { title: 'Balatro', developer: 'LocalThunk', releaseYear: 2024 },
  { title: 'Shovel Knight', developer: 'Yacht Club Games', releaseYear: 2014 },
  { title: 'Inside', developer: 'Playdead', releaseYear: 2016 },
  { title: 'Limbo', developer: 'Playdead', releaseYear: 2010 },
  { title: 'Ori and the Blind Forest', developer: 'Moon Studios', releaseYear: 2015 },
  { title: 'Ori and the Will of the Wisps', developer: 'Moon Studios', releaseYear: 2020 },
  { title: 'Return of the Obra Dinn', developer: 'Lucas Pope', releaseYear: 2018 },
  { title: 'Papers, Please', developer: 'Lucas Pope', releaseYear: 2013 },
  { title: 'Tunic', developer: 'Isometricorp Games', releaseYear: 2022 },
  { title: 'Inscryption', developer: 'Daniel Mullins Games', releaseYear: 2021 },
  { title: 'Vampire Survivors', developer: 'poncle', releaseYear: 2022 },
  { title: 'Dave the Diver', developer: 'Mintrocket', releaseYear: 2023 },
  { title: 'Dredge', developer: 'Black Salt Games', releaseYear: 2023 },
  { title: 'RimWorld', developer: 'Ludeon Studios', releaseYear: 2018 },
  { title: 'Dwarf Fortress', developer: 'Bay 12 Games', releaseYear: 2006 },
  { title: 'Factorio', developer: 'Wube Software', releaseYear: 2020 },
  { title: 'Satisfactory', developer: 'Coffee Stain Studios', releaseYear: 2024 },
  // 101 - 150
  { title: 'The Elder Scrolls V: Skyrim', developer: 'Bethesda Game Studios', releaseYear: 2011 },
  { title: 'The Elder Scrolls IV: Oblivion', developer: 'Bethesda Game Studios', releaseYear: 2006 },
  { title: 'The Elder Scrolls III: Morrowind', developer: 'Bethesda Game Studios', releaseYear: 2002 },
  { title: 'Fallout', developer: 'Interplay Productions', releaseYear: 1997 },
  { title: 'Fallout 2', developer: 'Black Isle Studios', releaseYear: 1998 },
  { title: 'Fallout 3', developer: 'Bethesda Game Studios', releaseYear: 2008 },
  { title: 'Fallout: New Vegas', developer: 'Obsidian Entertainment', releaseYear: 2010 },
  { title: 'Fallout 4', developer: 'Bethesda Game Studios', releaseYear: 2015 },
  { title: 'Mass Effect', developer: 'BioWare', releaseYear: 2007 },
  { title: 'Mass Effect 2', developer: 'BioWare', releaseYear: 2010 },
  { title: 'Mass Effect 3', developer: 'BioWare', releaseYear: 2012 },
  { title: 'Dragon Age: Origins', developer: 'BioWare', releaseYear: 2009 },
  { title: 'Star Wars: Knights of the Old Republic', developer: 'BioWare', releaseYear: 2003 },
  { title: 'Chrono Trigger', developer: 'Square', releaseYear: 1995 },
  { title: 'Final Fantasy VI', developer: 'Square', releaseYear: 1994 },
  { title: 'Final Fantasy VII', developer: 'Square', releaseYear: 1997 },
  { title: 'Final Fantasy IX', developer: 'Square', releaseYear: 2000 },
  { title: 'Final Fantasy X', developer: 'Square', releaseYear: 2001 },
  { title: 'Final Fantasy XII', developer: 'Square Enix', releaseYear: 2006 },
  { title: 'Final Fantasy Tactics', developer: 'Square', releaseYear: 1997 },
  { title: 'Final Fantasy VII Remake', developer: 'Square Enix', releaseYear: 2020 },
  { title: 'Final Fantasy VII Rebirth', developer: 'Square Enix', releaseYear: 2024 },
  { title: 'Kingdom Hearts II', developer: 'Square Enix', releaseYear: 2005 },
  { title: 'Dragon Quest XI S', developer: 'Square Enix', releaseYear: 2019 },
  { title: 'Persona 3 Reload', developer: 'P-Studio', releaseYear: 2024 },
  { title: 'Persona 4 Golden', developer: 'Atlus', releaseYear: 2012 },
  { title: 'Persona 5 Royal', developer: 'P-Studio', releaseYear: 2019 },
  { title: 'Metaphor: ReFantazio', developer: 'Studio Zero', releaseYear: 2024 },
  { title: 'Yakuza 0', developer: 'Ryu Ga Gotoku Studio', releaseYear: 2015 },
  { title: 'Yakuza: Like a Dragon', developer: 'Ryu Ga Gotoku Studio', releaseYear: 2020 },
  { title: 'NieR: Automata', developer: 'PlatinumGames', releaseYear: 2017 },
  { title: 'Bayonetta', developer: 'PlatinumGames', releaseYear: 2009 },
  { title: 'Metal Gear Solid', developer: 'Konami Computer Entertainment Japan', releaseYear: 1998 },
  { title: 'Metal Gear Solid 2: Sons of Liberty', developer: 'Konami Computer Entertainment Japan', releaseYear: 2001 },
  { title: 'Metal Gear Solid 3: Snake Eater', developer: 'Konami Computer Entertainment Japan', releaseYear: 2004 },
  { title: 'Metal Gear Solid V: The Phantom Pain', developer: 'Kojima Productions', releaseYear: 2015 },
  { title: 'Silent Hill', developer: 'Team Silent', releaseYear: 1999 },
  { title: 'Silent Hill 2', developer: 'Team Silent', releaseYear: 2001 },
  { title: 'Castlevania: Symphony of the Night', developer: 'Konami', releaseYear: 1997 },
  { title: 'Resident Evil', developer: 'Capcom', releaseYear: 1996 },
  { title: 'Resident Evil 2', developer: 'Capcom', releaseYear: 1998 },
  { title: 'Resident Evil 4', developer: 'Capcom', releaseYear: 2005 },
  { title: 'Resident Evil 7: Biohazard', developer: 'Capcom', releaseYear: 2017 },
  { title: 'Resident Evil Village', developer: 'Capcom', releaseYear: 2021 },
  { title: 'Devil May Cry 3', developer: 'Capcom', releaseYear: 2005 },
  { title: 'Devil May Cry 5', developer: 'Capcom', releaseYear: 2019 },
  { title: 'Street Fighter II', developer: 'Capcom', releaseYear: 1991 },
  { title: 'Monster Hunter: World', developer: 'Capcom', releaseYear: 2018 },
  { title: 'Ōkami', developer: 'Clover Studio', releaseYear: 2006 },
  { title: 'Mega Man X', developer: 'Capcom', releaseYear: 1993 },
  // 151 - 200
  { title: 'BioShock', developer: '2K Boston', releaseYear: 2007 },
  { title: 'BioShock Infinite', developer: 'Irrational Games', releaseYear: 2013 },
  { title: 'System Shock 2', developer: 'Looking Glass Studios', releaseYear: 1999 },
  { title: 'Deus Ex', developer: 'Ion Storm', releaseYear: 2000 },
  { title: 'Deus Ex: Human Revolution', developer: 'Eidos-Montréal', releaseYear: 2011 },
  { title: 'Dishonored', developer: 'Arkane Studios', releaseYear: 2012 },
  { title: 'Dishonored 2', developer: 'Arkane Studios', releaseYear: 2016 },
  { title: 'Prey', developer: 'Arkane Austin', releaseYear: 2017 },
  { title: 'DOOM', developer: 'id Software', releaseYear: 1993 },
  { title: 'DOOM II', developer: 'id Software', releaseYear: 1994 },
  { title: 'DOOM (2016)', developer: 'id Software', releaseYear: 2016 },
  { title: 'DOOM Eternal', developer: 'id Software', releaseYear: 2020 },
  { title: 'Quake', developer: 'id Software', releaseYear: 1996 },
  { title: 'Halo: Combat Evolved', developer: 'Bungie', releaseYear: 2001 },
  { title: 'Halo 2', developer: 'Bungie', releaseYear: 2004 },
  { title: 'Halo 3', developer: 'Bungie', releaseYear: 2007 },
  { title: 'Halo: Reach', developer: 'Bungie', releaseYear: 2010 },
  { title: 'Call of Duty 4: Modern Warfare', developer: 'Infinity Ward', releaseYear: 2007 },
  { title: 'Call of Duty: Modern Warfare 2', developer: 'Infinity Ward', releaseYear: 2009 },
  { title: 'Titanfall 2', developer: 'Respawn Entertainment', releaseYear: 2016 },
  { title: 'Star Wars Jedi: Fallen Order', developer: 'Respawn Entertainment', releaseYear: 2019 },
  { title: 'Shadow of the Colossus', developer: 'Team Ico', releaseYear: 2005 },
  { title: 'Ico', developer: 'Team Ico', releaseYear: 2001 },
  { title: 'Journey', developer: 'Thatgamecompany', releaseYear: 2012 },
  { title: 'Ghost of Tsushima', developer: 'Sucker Punch Productions', releaseYear: 2020 },
  { title: 'Horizon Zero Dawn', developer: 'Guerrilla Games', releaseYear: 2017 },
  { title: 'Death Stranding', developer: 'Kojima Productions', releaseYear: 2019 },
  { title: "Marvel's Spider-Man", developer: 'Insomniac Games', releaseYear: 2018 },
  { title: 'Ratchet & Clank: Rift Apart', developer: 'Insomniac Games', releaseYear: 2021 },
  { title: 'Alan Wake', developer: 'Remedy Entertainment', releaseYear: 2010 },
  { title: 'Alan Wake 2', developer: 'Remedy Entertainment', releaseYear: 2023 },
  { title: 'Control', developer: 'Remedy Entertainment', releaseYear: 2019 },
  { title: 'Subnautica', developer: 'Unknown Worlds Entertainment', releaseYear: 2018 },
  { title: 'Batman: Arkham Asylum', developer: 'Rocksteady Studios', releaseYear: 2009 },
  { title: 'Batman: Arkham City', developer: 'Rocksteady Studios', releaseYear: 2011 },
  { title: 'Middle-earth: Shadow of Mordor', developer: 'Monolith Productions', releaseYear: 2014 },
  { title: "Assassin's Creed II", developer: 'Ubisoft Montreal', releaseYear: 2009 },
  { title: "Assassin's Creed IV: Black Flag", developer: 'Ubisoft Montreal', releaseYear: 2013 },
  { title: 'Prince of Persia: The Sands of Time', developer: 'Ubisoft Montreal', releaseYear: 2003 },
  { title: 'Far Cry 3', developer: 'Ubisoft Montreal', releaseYear: 2012 },
  { title: 'Splinter Cell: Chaos Theory', developer: 'Ubisoft Montreal', releaseYear: 2005 },
  { title: 'Rayman Legends', developer: 'Ubisoft Montpellier', releaseYear: 2013 },
  { title: 'StarCraft', developer: 'Blizzard Entertainment', releaseYear: 1998 },
  { title: 'Warcraft III: Reign of Chaos', developer: 'Blizzard Entertainment', releaseYear: 2002 },
  { title: 'Diablo II', developer: 'Blizzard North', releaseYear: 2000 },
  { title: 'World of Warcraft', developer: 'Blizzard Entertainment', releaseYear: 2004 },
  { title: 'Civilization IV', developer: 'Firaxis Games', releaseYear: 2005 },
  { title: 'Civilization VI', developer: 'Firaxis Games', releaseYear: 2016 },
  { title: 'XCOM 2', developer: 'Firaxis Games', releaseYear: 2016 },
  { title: 'Tetris', developer: 'Alexey Pajitnov', releaseYear: 1984 },
];
