# The generator form's values. Never persisted; everything is drawn in the browser.
class Noshi
  include ActiveModel::Model

  # Sizes are points at 300 dpi. A nil position means "place it automatically";
  # otherwise it is the top of the text, in thousandths of the paper height.
  attr_accessor :ntype, :paper_size, :omotegaki, :names, :omotegaki_size, :font_size,
                :omotegaki_y, :names_y, :background_id

  SIZE_RANGE = (40..320)
  DEFAULTS = {
    ntype: 1, omotegaki: "御祝", names: ["船曳"], omotegaki_size: 175, font_size: 130
  }.freeze

  # Accepts deep-link params or saved settings (string or symbol keys) and
  # tolerates missing or out-of-range values.
  def self.from(raw)
    values = raw.to_h.symbolize_keys.slice(*%i[ntype paper_size omotegaki names omotegaki_size
                                               font_size omotegaki_y names_y background_id])
    new(values.compact)
  end

  def initialize(attributes = {})
    super(DEFAULTS.merge(attributes.to_h.symbolize_keys))
    self.ntype = [ntype.to_i, 1].max
    self.omotegaki = omotegaki.to_s
    self.names = Array(names).first(NoshiCatalog::MAX_NAMES).map(&:to_s)
    self.omotegaki_size = omotegaki_size.to_i.clamp(SIZE_RANGE)
    self.font_size = font_size.to_i.clamp(SIZE_RANGE)
    self.omotegaki_y = position(omotegaki_y)
    self.names_y = position(names_y)
    self.paper_size = default_paper_size unless NoshiCatalog::PAPER_SIZES.include?(paper_size)
  end

  def portrait? = paper_size.start_with?("縦")

  private

  def position(value)
    value.presence && value.to_i.clamp(0, 1000)
  end

  # A link to a portrait design has to open on portrait paper.
  def default_paper_size
    builtin = ntype <= NoshiCatalog::BUILTIN_DESIGN_COUNT
    builtin && NoshiCatalog.orientation_for(ntype) == "portrait" ? "縦B5" : "B5"
  end
end
