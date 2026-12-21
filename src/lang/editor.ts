// The editor's text in each language, on top of the card's (the editor file has its own copy of localize).
import './card';
import { addStrings } from '../localize';
import { editor as de } from './de.json';
import { editor as nl } from './nl.json';
import { editor as fr } from './fr.json';
import { editor as ro } from './ro.json';
import { editor as it } from './it.json';
import { editor as es } from './es.json';
import { editor as pl } from './pl.json';

addStrings({ de, nl, fr, ro, it, es, pl });
