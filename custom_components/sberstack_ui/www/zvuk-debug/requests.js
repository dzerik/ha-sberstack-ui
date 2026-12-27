// The server independently validates the operation, schema and user permissions.
export function samples(player) {
  const account = (action, fields = {}) => ({ type: 'zvuk/account', action, ...fields });
  const music = (action, fields = {}) => ({ type: 'zvuk/music', action, ...fields });
  const content_id = '1';
  return [
    ['Поиск', { type: 'zvuk/search', query: 'AC/DC', limit: 8 }],
    ['Быстрый поиск', { type: 'zvuk/search', query: 'Queen', quick: true }],
    ['Треки по ID', { type: 'zvuk/track_meta', ids: ['33956259'] }],
    ['Исполнитель', { type: 'zvuk/artist', content_id }],
    ['Дискография', music('discography', { content_id })],
    ['Альбом', { type: 'zvuk/release', content_id }],
    ['Плейлист', music('playlist', { content_id })],
    ['Витрина', { type: 'zvuk/discover', section: 'main' }],
    ['Жанры', { type: 'zvuk/discover', section: 'genres' }],
    ['Похожие треки', { type: 'zvuk/discover', section: 'related', content_id: '33956259' }],
    ['Радиостанции', { type: 'zvuk/discover', section: 'radio' }],
    ['Подбор по настроению', music('radio', { kind: 'wave', mood: 0.5, energy: 0.5 })],
    ['Книги и подкасты', music('spoken_search', { query: 'дозор' })],
    ['Главы книги', music('book', { content_id: '28852354' })],
    ['Выпуски подкаста', music('podcast', { content_id })],
    ['Состояние профиля', account('status')],
    ['Профиль', account('profile')],
    ['Статистика', account('statistics')],
    ['Избранное', music('library', { section: 'favorites' })],
    ['История', music('library', { section: 'history' })],
    ['Мои плейлисты', account('playlists')],
    ['Личный плейлист', account('playlist', { content_id })],
    ['Рекомендации', account('recommendations')],
    ['Отметки трека', account('membership', { kind: 'track', content_id: '33956259' })],
    ['Чёрный список', account('hidden')],
    ['Мои подкасты', account('podcasts')],
    ['Прослушанные выпуски', account('episodes')],
    ['Наличие текста', account('lyrics', { content_id: '33956259' })],
    ['Источники автоматизаций', { type: 'zvuk/automation_catalogue' }],
    ['Текущее воспроизведение', { type: 'zvuk/current', player }],
    ['Очередь Zvuk', { type: 'zvuk/queue', action: 'status', player }],
    ['Сохранённая сессия', { type: 'zvuk/recovery', player }],
  ];
}
