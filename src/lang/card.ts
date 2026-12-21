// The card's own text in each language. Named imports, so the editor's sections stay out of the card file.
import { addStrings } from '../localize';
import { card as de } from './de.json';
import { card as nl } from './nl.json';
import { card as fr } from './fr.json';
import { card as ro } from './ro.json';
import { card as it } from './it.json';
import { card as es } from './es.json';
import { card as pl } from './pl.json';

addStrings({ de, nl, fr, ro, it, es, pl });
