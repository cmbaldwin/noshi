module NoshisHelper
  # The occasions shown as one-tap buttons; the full list is in the menu below.
  QUICK_OCCASIONS = %w[御祝 御礼 内祝 寿 御歳暮 御年賀 御見舞 御霊前].freeze

  Design = Struct.new(:number, :kind, :orientation, :thumb, :url, :label, :background_id,
                      :preprinted, keyword_init: true)

  # Built-in designs, then approved community uploads numbered after them.
  def noshi_designs(community = [])
    builtin = NoshiCatalog::DESIGN_KINDS.map do |number, kind|
      Design.new(number: number, kind: kind, orientation: NoshiCatalog.orientation_for(number),
                 thumb: asset_path("noshi/thumbs/noshi#{number}-thumb.jpg"),
                 url: asset_path("noshi/noshi#{number}.jpg"),
                 label: t("editor.kinds.#{kind}.name"),
                 preprinted: NoshiCatalog::PREPRINTED_DESIGNS.include?(number))
    end

    builtin + Array(community).each.with_index(builtin.size + 1).map do |bg, number|
      Design.new(number: number, orientation: bg.orientation, background_id: bg.id,
                 thumb: url_for(bg.image.variant(resize_to_limit: [480, 480])),
                 url: url_for(bg.image), label: bg.title, preprinted: false)
    end
  end

  # A saved community design is found by id. If it has been removed we fall back
  # to the first design; its old number may now belong to someone else's.
  def selected_design(designs, noshi)
    found = if noshi.background_id.present?
              designs.find { |d| d.background_id.to_s == noshi.background_id.to_s }
            else
              designs.find { |d| d.number == noshi.ntype }
            end
    found || designs.first
  end

  def occasion_options
    NoshiCatalog.occasion_groups.map do |heading, labels|
      [heading ? t("editor.occasion_groups.#{heading}") : t("editor.occasion_groups.general"), labels]
    end
  end

  # What noshi_canvas.js needs to draw a saved noshi.
  def canvas_state(noshi, design)
    { paperSize: noshi.paper_size, omotegaki: noshi.omotegaki, names: noshi.names,
      omotegakiSize: noshi.omotegaki_size, fontSize: noshi.font_size,
      omotegakiY: noshi.omotegaki_y, namesY: noshi.names_y, preprinted: design.preprinted }
  end
end
