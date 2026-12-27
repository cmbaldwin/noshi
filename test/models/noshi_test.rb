require "test_helper"

class NoshiTest < ActiveSupport::TestCase
  test "defaults suit a first visit" do
    noshi = Noshi.new
    assert_equal ["御祝", 1, "B5"], [noshi.omotegaki, noshi.ntype, noshi.paper_size]
    assert_nil noshi.names_y
  end

  test "reads saved settings and ignores unknown or unusable values" do
    noshi = Noshi.from("ntype" => "3", "omotegaki_size" => "9999", "names" => %w[a b c d e f],
                       "names_y" => "640", "paper_size" => "Letter", "evil" => "x")
    assert_equal 3, noshi.ntype
    assert_equal Noshi::SIZE_RANGE.max, noshi.omotegaki_size
    assert_equal %w[a b c d e], noshi.names
    assert_equal 640, noshi.names_y
    assert_equal "B5", noshi.paper_size
  end

  test "keeps an occasion that was deliberately left empty" do
    assert_equal "", Noshi.from("omotegaki" => "").omotegaki
  end

  test "a portrait design opens on portrait paper" do
    assert_equal "縦B5", Noshi.from(ntype: "15").paper_size
    assert_equal "A4", Noshi.from(ntype: "3", paper_size: "A4").paper_size
  end
end

class NoshiCatalogTest < ActiveSupport::TestCase
  test "every design has a kind and every orientation offers each cord" do
    assert_equal (1..NoshiCatalog::BUILTIN_DESIGN_COUNT).to_a, NoshiCatalog::DESIGN_KINDS.keys
    NoshiCatalog::DESIGN_KINDS.group_by { |number, _| NoshiCatalog.orientation_for(number) }.each_value do |designs|
      assert_empty %w[bow cut condolence] - designs.map(&:last)
    end
  end

  test "occasions with a special cord are real occasions" do
    special = NoshiCatalog::CONDOLENCE_OCCASIONS + NoshiCatalog::CUT_OCCASIONS + NoshiCatalog::NEUTRAL_OCCASIONS
    assert_empty special - NoshiCatalog.occasions
    assert_equal "condolence", NoshiCatalog.occasion_kinds["御霊前"]
    assert_equal "cut", NoshiCatalog.occasion_kinds["寿"]
    assert_equal "bow", NoshiCatalog.occasion_kinds["御祝"]
  end

  test "groups contain every occasion once and are translated" do
    groups = NoshiCatalog.occasion_groups
    assert_equal NoshiCatalog.occasions, groups.flat_map(&:last)
    %i[ja en].each do |locale|
      groups.filter_map(&:first).each { |g| assert I18n.exists?("editor.occasion_groups.#{g}", locale), "#{locale} #{g}" }
    end
  end
end
