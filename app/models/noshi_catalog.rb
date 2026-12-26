# Shared, view-independent catalog of the generator's options. Used by both the
# HTML form (NoshisHelper) and the public JSON API (Api::V1) so they never drift.
module NoshiCatalog
  module_function

  PAPER_SIZES = %w[B5 A4 縦B5 縦A4].freeze
  MAX_NAMES = 5
  # noshi1..noshi21.jpg live in app/assets/images/noshi/. The first 14 are
  # landscape, the rest portrait (mirrors the form's landscape/portrait split).
  BUILTIN_DESIGN_COUNT = 21
  LANDSCAPE_DESIGN_COUNT = 14

  # Occasion labels (表書き) shown in the dropdown. Entries beginning with "┣"
  # are visual category separators, not selectable occasions.
  OMOTEGAKI = [
    "御祝", "┣━　結婚・出産", "寿", "祝御結婚", "入学内祝", "内祝", "御出産御祝",
    "┣━　弔事", "御霊前", "御仏前", "御供", "粗供養", "満中陰志", "志",
    "┣━　日頃のお礼", "心ばかり", "おみやげ", "おめでとう", "ありがとう",
    "ビンゴ賞", "御挨拶", "寸志", "目録", "粗品", "粗酒", "献金", "奉献",
    "御新築祝", "上棟御祝", "御引越祝", "奉納", "謝礼", "御礼", "感謝", "薄謝", "祈必勝",
    "┣━　順位", "優勝", "準優勝", "一位", "二位", "三位", "四位", "五位", "六位",
    "七位", "八位", "九位", "十位", "皆勤賞", "最優秀賞", "優秀賞", "参加賞", "敢闘賞", "成績優秀賞",
    "┣━　ゴルフ", "ぶうびい賞", "ドラコン賞", "ニアピン賞", "ベスグロ賞", "大波賞", "水平賞",
    "┣━　誕生日", "御誕生日祝", "還暦御祝",
    "┣━　進学・卒業・就職", "祝御卒業", "祝ご卒団", "祝ご卒園", "祝御入園", "祝御入学",
    "祝御進学", "祝御就職", "祝御成人",
    "┣━　舞台・公演", "初日祝い", "楽屋御見舞",
    "┣━　夏の挨拶", "御中元", "暑中御見舞", "暑中御伺", "残暑御見舞", "残暑御伺",
    "┣━　冬の挨拶", "御歳暮", "御年始", "御年賀", "お年玉", "寒中御見舞",
    "┣━　その他", "快気祝", "快気内祝", "御見舞", "御見舞い御礼", "御餞別", "松の葉",
    "御帯料", "御帯地料", "小袖料", "御袴料", "御袴地料", "初穂料", "御車代", "御車料",
    "玉串料", "記念品", "開店御祝", "開業御祝", "陣中御見舞",
    "一周年記念", "二周年記念", "三周年記念", "四周年記念", "五周年記念", "六周年記念",
    "七周年記念", "八周年記念", "九周年記念", "十周年記念"
  ].freeze

  # What each built-in design's cord (水引) is, which decides when it is proper:
  #   bow         蝶結び, can be retied: happy events that may happen again
  #   cut         結び切り, cannot be undone: weddings, recovery, get-well
  #   condolence  black, silver or yellow cords: funerals and memorials
  #   line        赤棒, a plain red band: casual gifts
  #   blank       no artwork
  DESIGN_KINDS = {
    1 => "bow", 2 => "cut", 3 => "condolence", 4 => "bow", 5 => "condolence",
    6 => "condolence", 7 => "line", 8 => "line", 9 => "bow", 10 => "cut",
    11 => "blank", 12 => "bow", 13 => "bow", 14 => "cut", 15 => "bow",
    16 => "bow", 17 => "bow", 18 => "bow", 19 => "cut", 20 => "condolence",
    21 => "condolence"
  }.freeze

  # 御中元 is already part of this artwork, so no occasion is drawn over it.
  PREPRINTED_DESIGNS = [16, 17].freeze

  CONDOLENCE_OCCASIONS = %w[御霊前 御仏前 御供 粗供養 満中陰志 志].freeze
  CUT_OCCASIONS = %w[寿 祝御結婚 快気祝 快気内祝 御見舞 御見舞い御礼
                     御帯料 御帯地料 小袖料 御袴料 御袴地料].freeze
  # Used with either cord depending on the event, so we don't suggest one.
  NEUTRAL_OCCASIONS = %w[献金 奉献 奉納 目録 御車代 御車料 初穂料 玉串料].freeze

  # The usual cord for each occasion, e.g. { "寿" => "cut" }.
  def occasion_kinds
    (occasions - NEUTRAL_OCCASIONS).index_with do |label|
      if CONDOLENCE_OCCASIONS.include?(label) then "condolence"
      elsif CUT_OCCASIONS.include?(label) then "cut"
      else "bow"
      end
    end
  end

  # [["結婚・出産", ["寿", ...]], ...]. Labels before the first separator have a
  # nil heading.
  def occasion_groups
    OMOTEGAKI.each_with_object([[nil, []]]) do |label, groups|
      if label.start_with?("┣")
        groups << [label.delete_prefix("┣━").strip.delete("　"), []]
      else
        groups.last.last << label
      end
    end
  end

  # Just the selectable occasions (separators removed).
  def occasions
    OMOTEGAKI.reject { |label| label.start_with?("┣") }
  end

  def orientation_for(design_number)
    design_number <= LANDSCAPE_DESIGN_COUNT ? "landscape" : "portrait"
  end
end
