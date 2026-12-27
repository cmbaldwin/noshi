module ApplicationHelper
  LANGUAGES = { ja: "日本語", en: "English" }.freeze

  # The current page in another language.
  def path_in_locale(locale)
    path = request.path.sub(%r{\A/(#{I18n.available_locales.join('|')})(?=/|\z)}, "")
    path = "" if path == "/"
    query = request.query_string.presence
    ["/#{locale}#{path}", query].compact.join("?")
  end

  def page_title
    content_for?(:title) ? "#{content_for(:title)} | Noshi 熨斗" : t("site_title")
  end
end
