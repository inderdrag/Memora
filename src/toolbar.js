import {readerShell} from './shelf';
import {b} from './lake';
import {phone,esc,ic,tool} from './shared';
export const modes=[
  ['select','MousePointer2','Выделить и переместить · V'],
  ['pan','Hand','Перемещать лист · H или пробел'],
  ['pen','PenLine','Ручка · P'],
  ['marker','Highlighter','Маркер · M'],
  ['eraser','Eraser','Ластик по штриху · E'],
  ['text','Type','Текст · T']
];
export const handles=['nw','n','ne','e','se','s','sw','w'];
export const tones=['#ffffff','#fff9eb','#f1f6fc'];
export const grids={squares:'Клетка',lines:'Линейка',dots:'Точки',plain:'Чистый'};
import {clockBtn} from './pomodoro';
export const toolbar=(d,subject)=>'<div class="workhead bar">'+b('back',ic('ArrowLeft')+'<span class="backText">Назад</span>','backBtn','Вернуться к списку')+
 '<div class="worktitle"><strong>'+esc(d.title)+'</strong><div class="meta"><span id="workSubject">'+esc(subject)+'</span> <span id="saved">Сохранено</span></div></div><span class="end"></span>'+clockBtn()+
 (d.bookId?'<div class="bookmodes">'+b('readmode','Книга')+b('bothmode','Рядом')+b('writemode','Тетрадь')+'</div>':d.example===0?tool('split','Columns2','Учебный пример рядом'):'')+
 (d.bookId?b('exercises',ic('ListChecks')+'<span>Задачи</span>','taskLaunch','Задания из книги'):'')+
 b('code',ic('CodeXml')+'<span>Код</span>','codeLaunch','Открыть редактор кода')+
 b('analyze',ic('Scan')+'<span class="label">В конспект</span>','','Распознать лист и создать карточки')+
 b('card',ic('cards')+'<span class="label">Карточка</span>','outline','Создать карточку')+
 (d.worksheet?b('export',ic('Download')+'Скачать','primary','Скачать решения по заданиям'):tool('export','Download','Сохранить весь лист в PNG'))+tool('focus','Maximize','Без панелей · F11')+tool('docMenu','MoreHorizontal','Действия с тетрадью','outline')+'</div>'+
 '<div class="bar tools">'+tool('undo','Undo2','Отменить · Ctrl+Z')+tool('redo','Redo2','Повторить · Ctrl+Y')+'<i></i>'+
 modes.map(([id,icon,label])=>b(id,ic(icon)+'<span class="modeName">'+({select:'Выделить',pan:'Рука',pen:'Перо',marker:'Маркер',eraser:'Ластик',text:'Текст'})[id]+'</span>','modeBtn',label)).join('')+
 b('image',ic('ImagePlus')+'<span class="modeName">Фото</span>','modeBtn','Вставить фото · Ctrl+V')+'<i></i><div id="palette" class="bar"></div><span class="end"></span>'+
 tool('options','Settings2','Толщина, цвет и сглаживание')+tool('paper','Grid2X2','Вид листа')+'</div>'+
 '<div id="desk">'+(d.bookId?readerShell():d.example===0?'<article id="lesson"><div class="meta">Механика · Стр. 84</div><h1>Законы движения</h1><p>Представим тележку на гладкой поверхности. Если толкнуть её сильнее, скорость будет меняться быстрее. Что произойдёт, если положить в тележку груз?</p><svg viewBox="0 0 320 125"><g fill="none" stroke="currentColor" stroke-width="2"><path d="M12 99H306M68 36H164V77H68Z M164 56H266L253 48M266 56L253 64"/><circle cx="88" cy="88" r="10"/><circle cx="144" cy="88" r="10"/></g><g fill="currentColor" font-size="20" font-style="italic"><text x="108" y="63">m</text><text x="215" y="45">F</text></g></svg><p><mark>Ускорение тела прямо пропорционально равнодействующей сил и обратно пропорционально его массе.</mark></p></article><div id="divider" role="separator" aria-label="Ширина учебника"></div>':'')+
 '<div id="stage"><canvas id="base" aria-label="Поле для рисования"></canvas>'+
 '<div id="selection" hidden>'+handles.map(h=>'<span data-resize="'+h+'"></span>').join('')+'</div>'+
 '<div id="context" hidden>'+tool('pen','PenLine','Писать поверх')+tool('editText','Type','Изменить текст')+tool('duplicate','Copy','Дублировать · Ctrl+D')+tool('front','BringToFront','На передний план')+tool('rear','SendToBack','На задний план')+tool('delete','Trash2','Удалить · Del')+'</div>'+
 '<textarea id="textedit" placeholder="Введите текст" aria-label="Текст на листе" hidden></textarea>'+
 '<input type="file" id="files" multiple accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif" hidden>'+
 '<div id="hint" hidden><strong>Начните писать</strong><br>'+(phone?'Двумя пальцами можно двигать и приближать лист':'Или вставьте фото через Ctrl+V')+'</div></div></div>'+
 '<div class="workfoot bar">'+tool('prev','ChevronLeft','Предыдущий лист')+b('pages','','','Все листы')+tool('next','ChevronRight','Следующий лист')+(d.worksheet?'':b('append',ic('Plus')+'<span class="wideLabel">Лист</span>','outline','Добавить лист'))+
 '<span class="end caption">Пробел — перемещение · Ctrl + колесо — масштаб</span><span class="end"></span>'+tool('out','Minus','Уменьшить')+b('reset','100%','','Вернуть масштаб 100%')+tool('in','Plus','Увеличить')+tool('fit','Scan','Показать все объекты')+'</div>'+
 '<div id="flyout" hidden></div><div class="unfocus">'+tool('focus','Minimize','Вернуть панели · F11')+'</div>';
